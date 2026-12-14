#import <Foundation/Foundation.h>

NS_ASSUME_NONNULL_BEGIN

@interface HymnSheetOrtRunner : NSObject

- (nullable instancetype)initWithEncoderPath:(NSString *)encoderPath
                                 decoderPath:(NSString *)decoderPath
                                       error:(NSError * _Nullable * _Nullable)error;

- (nullable NSArray<NSDictionary<NSString *, NSNumber *> *> *)
    runStaffWithInputFloats:(const float *)inputFloats
                     height:(NSInteger)height
                      width:(NSInteger)width
                      error:(NSError * _Nullable * _Nullable)error;

@end

NS_ASSUME_NONNULL_END
