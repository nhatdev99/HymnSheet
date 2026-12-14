#import "HymnSheetOrtRunner.h"
#import "onnxruntime_c_api.h"
#include <math.h>
#include <stdlib.h>
#include <string.h>

static NSString * const kOrtErrorDomain = @"HymnSheetOrtRunnerError";
static const int kNumCaches = 32;
static const int kNumBaseOutputs = 7;

static BOOL checkOrtStatus(const OrtApi *api, OrtStatus *status, NSError **error) {
  if (status == NULL) {
    return YES;
  }
  const char *msg = api->GetErrorMessage(status);
  NSString *desc = msg ? [NSString stringWithUTF8String:msg] : @"ONNX Runtime error";
  api->ReleaseStatus(status);
  if (error != NULL) {
    *error = [NSError errorWithDomain:kOrtErrorDomain
                                 code:1
                             userInfo:@{NSLocalizedDescriptionKey: desc}];
  }
  return NO;
}

static int64_t argmaxFloatValue(const OrtApi *api, OrtValue *val) {
  if (val == NULL) return 0;
  OrtTensorTypeAndShapeInfo *info = NULL;
  if (api->GetTensorTypeAndShape(val, &info) != NULL || info == NULL) {
    return 0;
  }
  size_t elemCount = 0;
  OrtStatus *st = api->GetTensorShapeElementCount(info, &elemCount);
  size_t lastDim = elemCount;
  size_t dimCount = 0;
  if (st == NULL && api->GetDimensionsCount(info, &dimCount) == NULL && dimCount > 0 && dimCount <= 4) {
    int64_t dims[4] = {0, 0, 0, 0};
    if (api->GetDimensions(info, dims, dimCount) == NULL && dims[dimCount - 1] > 0) {
      lastDim = (size_t)dims[dimCount - 1];
    }
  }
  api->ReleaseTensorTypeAndShapeInfo(info);
  if (st != NULL) {
    api->ReleaseStatus(st);
    return 0;
  }
  if (elemCount == 0 || lastDim == 0) return 0;

  void *rawData = NULL;
  st = api->GetTensorMutableData(val, &rawData);
  if (st != NULL || rawData == NULL) {
    if (st != NULL) api->ReleaseStatus(st);
    return 0;
  }

  size_t offset = elemCount >= lastDim ? (elemCount - lastDim) : 0;
  const float *floats = ((const float *)rawData) + offset;
  size_t bestIdx = 0;
  float bestVal = floats[0];
  for (size_t i = 1; i < lastDim; i++) {
    if (floats[i] > bestVal) {
      bestVal = floats[i];
      bestIdx = i;
    }
  }
  return (int64_t)bestIdx;
}

static double estimateAttentionX(const OrtApi *api,
                                 OrtValue *val,
                                 size_t visualTokens,
                                 size_t widthPatches) {
  if (val == NULL || visualTokens == 0 || widthPatches == 0) return 0.0;
  OrtTensorTypeAndShapeInfo *info = NULL;
  if (api->GetTensorTypeAndShape(val, &info) != NULL || info == NULL) {
    return 0.0;
  }
  size_t elemCount = 0;
  OrtStatus *st = api->GetTensorShapeElementCount(info, &elemCount);
  api->ReleaseTensorTypeAndShapeInfo(info);
  if (st != NULL) {
    api->ReleaseStatus(st);
    return 0.0;
  }
  if (elemCount < widthPatches) return 0.0;

  void *rawData = NULL;
  st = api->GetTensorMutableData(val, &rawData);
  if (st != NULL || rawData == NULL) {
    if (st != NULL) api->ReleaseStatus(st);
    return 0.0;
  }

  const float *floats = (const float *)rawData;
  size_t start = elemCount > visualTokens ? (elemCount - visualTokens) : 0;
  size_t len = elemCount - start;
  double weightedSum = 0.0;
  double totalWeight = 0.0;
  for (size_t i = 0; i < len; i++) {
    double w = (double)floats[start + i];
    if (w < 0.0) w = 0.0;
    size_t col = i % widthPatches;
    weightedSum += w * (((double)col + 0.5) / (double)widthPatches);
    totalWeight += w;
  }
  if (totalWeight <= 0.0) return 0.0;
  double x = weightedSum / totalWeight;
  if (x < 0.0) x = 0.0;
  if (x > 1.0) x = 1.0;
  return x;
}

@implementation HymnSheetOrtRunner {
  const OrtApi *_api;
  OrtEnv *_env;
  OrtSessionOptions *_encOpts;
  OrtSessionOptions *_decOpts;
  OrtSession *_encoder;
  OrtSession *_decoder;
  OrtMemoryInfo *_memInfo;
}

- (nullable instancetype)initWithEncoderPath:(NSString *)encoderPath
                                 decoderPath:(NSString *)decoderPath
                                       error:(NSError * _Nullable * _Nullable)error {
  self = [super init];
  if (!self) return nil;

  _api = OrtGetApiBase()->GetApi(ORT_API_VERSION);
  if (_api == NULL) {
    if (error) {
      *error = [NSError errorWithDomain:kOrtErrorDomain
                                   code:2
                               userInfo:@{NSLocalizedDescriptionKey: @"Không khởi tạo được bộ xử lý bản nhạc trên máy."}];
    }
    return nil;
  }

  if (!checkOrtStatus(_api, _api->CreateEnv(ORT_LOGGING_LEVEL_WARNING, "HymnSheetOmr", &_env), error)) {
    return nil;
  }
  if (!checkOrtStatus(_api, _api->CreateSessionOptions(&_encOpts), error)) {
    return nil;
  }
  if (!checkOrtStatus(_api, _api->SetIntraOpNumThreads(_encOpts, 2), error)) {
    return nil;
  }
  if (!checkOrtStatus(_api, _api->CreateSessionOptions(&_decOpts), error)) {
    return nil;
  }
  if (!checkOrtStatus(_api, _api->SetIntraOpNumThreads(_decOpts, 2), error)) {
    return nil;
  }
  if (!checkOrtStatus(_api, _api->CreateCpuMemoryInfo(OrtArenaAllocator, OrtMemTypeDefault, &_memInfo), error)) {
    return nil;
  }
  if (!checkOrtStatus(_api, _api->CreateSession(_env, encoderPath.UTF8String, _encOpts, &_encoder), error)) {
    return nil;
  }
  if (!checkOrtStatus(_api, _api->CreateSession(_env, decoderPath.UTF8String, _decOpts, &_decoder), error)) {
    return nil;
  }

  return self;
}

- (void)dealloc {
  if (_api != NULL) {
    if (_decoder != NULL) _api->ReleaseSession(_decoder);
    if (_encoder != NULL) _api->ReleaseSession(_encoder);
    if (_memInfo != NULL) _api->ReleaseMemoryInfo(_memInfo);
    if (_decOpts != NULL) _api->ReleaseSessionOptions(_decOpts);
    if (_encOpts != NULL) _api->ReleaseSessionOptions(_encOpts);
    if (_env != NULL) _api->ReleaseEnv(_env);
  }
}

- (nullable NSArray<NSDictionary<NSString *, NSNumber *> *> *)
    runStaffWithInputFloats:(const float *)inputFloats
                     height:(NSInteger)height
                      width:(NSInteger)width
                      error:(NSError * _Nullable * _Nullable)error {
  const OrtApi *api = _api;

  // 1. Run Encoder
  int64_t encShape[4] = {1, 1, (int64_t)height, (int64_t)width};
  size_t inputByteSize = (size_t)(height * width) * sizeof(float);
  OrtValue *encInput = NULL;
  if (!checkOrtStatus(api,
                      api->CreateTensorWithDataAsOrtValue(_memInfo,
                                                           (void *)inputFloats,
                                                           inputByteSize,
                                                           encShape,
                                                           4,
                                                           ONNX_TENSOR_ELEMENT_DATA_TYPE_FLOAT,
                                                           &encInput),
                      error)) {
    return nil;
  }

  const char *encInNames[1] = {"input"};
  const char *encOutNames[1] = {"output"};
  const OrtValue *encInVals[1] = {encInput};
  OrtValue *encOutVals[1] = {NULL};

  BOOL encOk = checkOrtStatus(api,
                              api->Run(_encoder, NULL, encInNames, encInVals, 1, encOutNames, 1, encOutVals),
                              error);
  api->ReleaseValue(encInput);
  if (!encOk || encOutVals[0] == NULL) {
    if (encOutVals[0] != NULL) api->ReleaseValue(encOutVals[0]);
    return nil;
  }

  OrtValue *contextVal = encOutVals[0];
  OrtTensorTypeAndShapeInfo *ctxInfo = NULL;
  size_t seqVisual = 1;
  size_t hiddenDim = 512;
  if (api->GetTensorTypeAndShape(contextVal, &ctxInfo) == NULL && ctxInfo != NULL) {
    size_t dimCount = 0;
    if (api->GetDimensionsCount(ctxInfo, &dimCount) == NULL && dimCount >= 3) {
      int64_t dims[4] = {0, 0, 0, 0};
      size_t queryCount = dimCount > 4 ? 4 : dimCount;
      if (api->GetDimensions(ctxInfo, dims, queryCount) == NULL) {
        if (dims[1] > 0) seqVisual = (size_t)dims[1];
        if (dims[2] > 0) hiddenDim = (size_t)dims[2];
      }
    }
    api->ReleaseTensorTypeAndShapeInfo(ctxInfo);
  }

  // Create reduced [1, 1, hiddenDim] context tensor for step > 0
  float *reducedBuf = (float *)calloc(hiddenDim, sizeof(float));
  void *ctxRaw = NULL;
  if (api->GetTensorMutableData(contextVal, &ctxRaw) == NULL && ctxRaw != NULL) {
    memcpy(reducedBuf, ctxRaw, hiddenDim * sizeof(float));
  }
  int64_t reducedShape[3] = {1, 1, (int64_t)hiddenDim};
  OrtValue *reducedContextVal = NULL;
  if (!checkOrtStatus(api,
                      api->CreateTensorWithDataAsOrtValue(_memInfo,
                                                           reducedBuf,
                                                           hiddenDim * sizeof(float),
                                                           reducedShape,
                                                           3,
                                                           ONNX_TENSOR_ELEMENT_DATA_TYPE_FLOAT,
                                                           &reducedContextVal),
                      error)) {
    free(reducedBuf);
    api->ReleaseValue(contextVal);
    return nil;
  }

  // 2. Prepare 32 empty KV-cache tensors: shape [1, 8, 0, 64]
  float dummyFloat = 0.0f;
  int64_t emptyCacheShape[4] = {1, 8, 0, 64};
  OrtValue *caches[kNumCaches];
  for (int i = 0; i < kNumCaches; i++) {
    caches[i] = NULL;
  }

  BOOL initCachesOk = YES;
  for (int i = 0; i < kNumCaches; i++) {
    if (!checkOrtStatus(api,
                        api->CreateTensorWithDataAsOrtValue(_memInfo,
                                                             &dummyFloat,
                                                             0,
                                                             emptyCacheShape,
                                                             4,
                                                             ONNX_TENSOR_ELEMENT_DATA_TYPE_FLOAT,
                                                             &caches[i]),
                        error)) {
      initCachesOk = NO;
      break;
    }
  }

  if (!initCachesOk) {
    for (int i = 0; i < kNumCaches; i++) {
      if (caches[i] != NULL) api->ReleaseValue(caches[i]);
    }
    api->ReleaseValue(reducedContextVal);
    free(reducedBuf);
    api->ReleaseValue(contextVal);
    return nil;
  }

  // Static input/output name tables for decoder
  static const char *kBaseInNames[7] = {
    "rhythms", "pitchs", "lifts", "articulations", "slurs", "context", "cache_len"
  };
  static const char *kBaseOutNames[kNumBaseOutputs] = {
    "out_rhythms", "out_pitchs", "out_lifts",
    "out_positions", "out_articulations", "out_slurs", "attention"
  };
  static const char *kCacheInNames[kNumCaches] = {
    "cache_in0", "cache_in1", "cache_in2", "cache_in3",
    "cache_in4", "cache_in5", "cache_in6", "cache_in7",
    "cache_in8", "cache_in9", "cache_in10", "cache_in11",
    "cache_in12", "cache_in13", "cache_in14", "cache_in15",
    "cache_in16", "cache_in17", "cache_in18", "cache_in19",
    "cache_in20", "cache_in21", "cache_in22", "cache_in23",
    "cache_in24", "cache_in25", "cache_in26", "cache_in27",
    "cache_in28", "cache_in29", "cache_in30", "cache_in31"
  };
  static const char *kCacheOutNames[kNumCaches] = {
    "cache_out0", "cache_out1", "cache_out2", "cache_out3",
    "cache_out4", "cache_out5", "cache_out6", "cache_out7",
    "cache_out8", "cache_out9", "cache_out10", "cache_out11",
    "cache_out12", "cache_out13", "cache_out14", "cache_out15",
    "cache_out16", "cache_out17", "cache_out18", "cache_out19",
    "cache_out20", "cache_out21", "cache_out22", "cache_out23",
    "cache_out24", "cache_out25", "cache_out26", "cache_out27",
    "cache_out28", "cache_out29", "cache_out30", "cache_out31"
  };

  const char *decInNames[7 + kNumCaches];
  const char *decOutNames[kNumBaseOutputs + kNumCaches];
  for (int i = 0; i < 7; i++) decInNames[i] = kBaseInNames[i];
  for (int i = 0; i < kNumCaches; i++) decInNames[7 + i] = kCacheInNames[i];
  for (int i = 0; i < kNumBaseOutputs; i++) decOutNames[i] = kBaseOutNames[i];
  for (int i = 0; i < kNumCaches; i++) decOutNames[kNumBaseOutputs + i] = kCacheOutNames[i];

  int64_t rhythmTok = 1; // BOS
  int64_t pitchTok = 0;
  int64_t liftTok = 0;
  int64_t artTok = 0;
  int64_t slurTok = 0;
  int64_t cacheLenVal = 0;

  int64_t shape1x1[2] = {1, 1};
  int64_t shape1[1] = {1};
  const int64_t kEosToken = 2;
  const int kMaxSteps = 384;
  size_t widthPatches = (size_t)(width / 16);

  NSMutableArray<NSDictionary<NSString *, NSNumber *> *> *decoded = [NSMutableArray array];
  BOOL loopFailed = NO;

  for (int step = 0; step < kMaxSteps; step++) {
    cacheLenVal = (int64_t)step;
    OrtValue *tRhythm = NULL;
    OrtValue *tPitch = NULL;
    OrtValue *tLift = NULL;
    OrtValue *tArt = NULL;
    OrtValue *tSlur = NULL;
    OrtValue *tCacheLen = NULL;

    BOOL prepOk =
      checkOrtStatus(api, api->CreateTensorWithDataAsOrtValue(_memInfo, &rhythmTok, sizeof(int64_t), shape1x1, 2, ONNX_TENSOR_ELEMENT_DATA_TYPE_INT64, &tRhythm), error) &&
      checkOrtStatus(api, api->CreateTensorWithDataAsOrtValue(_memInfo, &pitchTok, sizeof(int64_t), shape1x1, 2, ONNX_TENSOR_ELEMENT_DATA_TYPE_INT64, &tPitch), error) &&
      checkOrtStatus(api, api->CreateTensorWithDataAsOrtValue(_memInfo, &liftTok, sizeof(int64_t), shape1x1, 2, ONNX_TENSOR_ELEMENT_DATA_TYPE_INT64, &tLift), error) &&
      checkOrtStatus(api, api->CreateTensorWithDataAsOrtValue(_memInfo, &artTok, sizeof(int64_t), shape1x1, 2, ONNX_TENSOR_ELEMENT_DATA_TYPE_INT64, &tArt), error) &&
      checkOrtStatus(api, api->CreateTensorWithDataAsOrtValue(_memInfo, &slurTok, sizeof(int64_t), shape1x1, 2, ONNX_TENSOR_ELEMENT_DATA_TYPE_INT64, &tSlur), error) &&
      checkOrtStatus(api, api->CreateTensorWithDataAsOrtValue(_memInfo, &cacheLenVal, sizeof(int64_t), shape1, 1, ONNX_TENSOR_ELEMENT_DATA_TYPE_INT64, &tCacheLen), error);

    if (!prepOk) {
      if (tRhythm) api->ReleaseValue(tRhythm);
      if (tPitch) api->ReleaseValue(tPitch);
      if (tLift) api->ReleaseValue(tLift);
      if (tArt) api->ReleaseValue(tArt);
      if (tSlur) api->ReleaseValue(tSlur);
      if (tCacheLen) api->ReleaseValue(tCacheLen);
      loopFailed = YES;
      break;
    }

    const OrtValue *decInVals[7 + kNumCaches];
    decInVals[0] = tRhythm;
    decInVals[1] = tPitch;
    decInVals[2] = tLift;
    decInVals[3] = tArt;
    decInVals[4] = tSlur;
    decInVals[5] = (step == 0) ? contextVal : reducedContextVal;
    decInVals[6] = tCacheLen;
    for (int i = 0; i < kNumCaches; i++) {
      decInVals[7 + i] = caches[i];
    }

    OrtValue *decOutVals[kNumBaseOutputs + kNumCaches];
    memset(decOutVals, 0, sizeof(decOutVals));

    BOOL runOk = checkOrtStatus(api,
                                api->Run(_decoder,
                                         NULL,
                                         decInNames,
                                         decInVals,
                                         7 + kNumCaches,
                                         decOutNames,
                                         kNumBaseOutputs + kNumCaches,
                                         decOutVals),
                                error);

    api->ReleaseValue(tRhythm);
    api->ReleaseValue(tPitch);
    api->ReleaseValue(tLift);
    api->ReleaseValue(tArt);
    api->ReleaseValue(tSlur);
    api->ReleaseValue(tCacheLen);

    if (!runOk) {
      for (int i = 0; i < kNumBaseOutputs + kNumCaches; i++) {
        if (decOutVals[i] != NULL) api->ReleaseValue(decOutVals[i]);
      }
      loopFailed = YES;
      break;
    }

    // Swap KV caches
    for (int i = 0; i < kNumCaches; i++) {
      if (caches[i] != NULL) api->ReleaseValue(caches[i]);
      caches[i] = decOutVals[kNumBaseOutputs + i];
    }

    int64_t nextRhythm = argmaxFloatValue(api, decOutVals[0]);
    int64_t nextPitch = argmaxFloatValue(api, decOutVals[1]);
    int64_t nextLift = argmaxFloatValue(api, decOutVals[2]);
    int64_t nextPos = argmaxFloatValue(api, decOutVals[3]);
    int64_t nextArt = argmaxFloatValue(api, decOutVals[4]);
    int64_t nextSlur = argmaxFloatValue(api, decOutVals[5]);
    double xNorm = estimateAttentionX(api, decOutVals[6], seqVisual, widthPatches);

    for (int i = 0; i < kNumBaseOutputs; i++) {
      if (decOutVals[i] != NULL) api->ReleaseValue(decOutVals[i]);
    }

    if (nextRhythm == kEosToken) {
      break;
    }

    [decoded addObject:@{
      @"rhythmId": @((NSInteger)nextRhythm),
      @"pitchId": @((NSInteger)nextPitch),
      @"liftId": @((NSInteger)nextLift),
      @"positionId": @((NSInteger)nextPos),
      @"articulationId": @((NSInteger)nextArt),
      @"slurId": @((NSInteger)nextSlur),
      @"xNorm": @(xNorm)
    }];

    rhythmTok = nextRhythm;
    pitchTok = nextPitch;
    liftTok = nextLift;
    artTok = nextArt;
    slurTok = nextSlur;
  }

  for (int i = 0; i < kNumCaches; i++) {
    if (caches[i] != NULL) api->ReleaseValue(caches[i]);
  }
  api->ReleaseValue(reducedContextVal);
  free(reducedBuf);
  api->ReleaseValue(contextVal);

  return loopFailed ? nil : decoded;
}

@end
