# On-device camera AR model (ADR-030)

`efficientdet_lite2.tflite`: MediaPipe Object Detector, EfficientDet-Lite2, int8, COCO-80 classes.

- Source: https://storage.googleapis.com/mediapipe-models/object_detector/efficientdet_lite2/int8/latest/efficientdet_lite2.tflite
- Downloaded: 10 Dec 2026, 7,515,971 bytes, SHA-256 `b3f50554cb0ea559e90328845f7d9ba4d13c8bff372914d24e06bc8bb72fa896`
- Licence: Apache License 2.0 (Google MediaPipe model card)

The web app serves this file itself, so detection runs in the learner's browser with no outside
service. The WebAssembly runtime is copied from `@mediapipe/tasks-vision` (Apache-2.0) into
`public/mediapipe/` by `scripts/copy-ar-assets.mjs` on install.
