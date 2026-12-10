# On-device camera AR model (ADR-030)

`efficientdet_lite2.tflite`: MediaPipe Object Detector, EfficientDet-Lite2, **float32**, COCO-80 classes
(replaced the int8 file on 10 Dec: higher scores on the right objects and faster on the GPU, see ADR-030).

- Source: https://storage.googleapis.com/mediapipe-models/object_detector/efficientdet_lite2/float32/latest/efficientdet_lite2.tflite
- Downloaded: 10 Dec 2026, 23,096,891 bytes, SHA-256 `ad2abbf2b4e10585e15176fd7b5ef03c28dda959ae26fc142549fdd1814db91d`
- Licence: Apache License 2.0 (Google MediaPipe model card)

The web app serves this file itself, so detection runs in the learner's browser with no outside
service. The WebAssembly runtime is copied from `@mediapipe/tasks-vision` (Apache-2.0) into
`public/mediapipe/` by `scripts/copy-ar-assets.mjs` on install.
