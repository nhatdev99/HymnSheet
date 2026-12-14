#!/usr/bin/env bash
set -euo pipefail

ORT_VERSION="${ORT_VERSION:-1.24.3}"
DEST_DIR="modules/hymnsheet-omr/ios/Frameworks"
XCFRAMEWORK_DIR="${DEST_DIR}/onnxruntime.xcframework"

if [ -d "${XCFRAMEWORK_DIR}" ]; then
  echo "onnxruntime.xcframework already present at ${XCFRAMEWORK_DIR}"
  exit 0
fi

TMP_DIR="$(mktemp -d)"
trap 'rm -rf "${TMP_DIR}"' EXIT

NUPKG_URL="https://api.nuget.org/v3-flatcontainer/microsoft.ml.onnxruntime/${ORT_VERSION}/microsoft.ml.onnxruntime.${ORT_VERSION}.nupkg"
echo "Downloading official Microsoft.ML.OnnxRuntime ${ORT_VERSION} from nuget.org..."
curl -fL --retry 3 -o "${TMP_DIR}/ort.nupkg" "${NUPKG_URL}"

unzip -q "${TMP_DIR}/ort.nupkg" "runtimes/ios/native/onnxruntime.xcframework.zip" -d "${TMP_DIR}"
mkdir -p "${DEST_DIR}"
unzip -q "${TMP_DIR}/runtimes/ios/native/onnxruntime.xcframework.zip" -d "${DEST_DIR}"

if [ ! -d "${XCFRAMEWORK_DIR}" ]; then
  echo "Failed to extract onnxruntime.xcframework into ${DEST_DIR}" >&2
  exit 1
fi

echo "Extracted ${XCFRAMEWORK_DIR} successfully."
ls -la "${XCFRAMEWORK_DIR}/ios-arm64/onnxruntime.framework/Headers/" || true
