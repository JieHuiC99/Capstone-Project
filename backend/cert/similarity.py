"""Meaning similarity for free-text answers (FR-CERT-02, a Could requirement).

``BertSimilarity`` embeds both sentences with a Japanese Sentence-BERT model
(``sonoisa/sentence-bert-base-ja-mean-tokens-v2``: Tohoku Japanese BERT
fine-tuned for sentence similarity, CC BY-SA 4.0) and returns the cosine
similarity of the mean-pooled token embeddings.

``KanaSimilarity`` is the dependency-free fallback and the test stand-in:
1 - kana-normalised CER against the reference (voice/kana.py).

``HybridSimilarity`` (the default) requires both form and meaning to match:
min(kana similarity, max(BERT on the original text, BERT on both texts
converted to hiragana)). A live check on 8 Nov 2026 showed that BERT alone
scored a correct all-kana answer only 0.50 (beginners often write in kana),
while kana similarity alone gave 0.88 to a negated sentence. The combination
fixes the first problem but is still imperfect (e.g. tense errors score highly);
see L-20 and eval/cert_similarity.py.

Which engine is used is set by ``CERT_SIMILARITY``. The thresholds that turn a
similarity into points are provisional until calibrated against the
developer's human judgements (eval/cert_similarity.py).
"""

import threading
from functools import cache

from django.conf import settings
from django.utils.module_loading import import_string

from voice.engines import VoiceUnavailable


class KanaSimilarity:
    name = "kana-cer"

    def similarity(self, answer: str, reference: str) -> float:
        from voice import kana

        return max(0.0, 1.0 - kana.kana_cer(reference, answer))


class BertSimilarity:
    def __init__(self, model_id: str | None = None):
        self.model_id = model_id or settings.CERT_BERT_MODEL
        self.name = f"transformers:{self.model_id}"
        self._lock = threading.Lock()
        try:
            import torch
            from transformers import AutoModel, AutoTokenizer
        except ImportError as exc:
            raise VoiceUnavailable("torch/transformers are not installed") from exc
        self._torch = torch
        self.tokenizer = AutoTokenizer.from_pretrained(self.model_id)
        self.model = AutoModel.from_pretrained(self.model_id).eval()

    def _embed(self, texts):
        torch = self._torch
        batch = self.tokenizer(texts, padding=True, truncation=True, return_tensors="pt")
        with torch.inference_mode():
            output = self.model(**batch).last_hidden_state
        mask = batch["attention_mask"].unsqueeze(-1).float()
        pooled = (output * mask).sum(1) / mask.sum(1).clamp(min=1e-9)
        return torch.nn.functional.normalize(pooled, dim=1)

    def similarity(self, answer: str, reference: str) -> float:
        with self._lock:
            a, b = self._embed([answer, reference])
        return float((a * b).sum())


class HybridSimilarity:
    name = "bert+kana"

    def __init__(self):
        self.bert = BertSimilarity()
        self.kana = KanaSimilarity()
        self.name = f"bert+kana ({self.bert.model_id})"

    def similarity(self, answer: str, reference: str) -> float:
        from voice.kana import kata_to_hira, to_katakana

        form = self.kana.similarity(answer, reference)
        meaning = max(
            self.bert.similarity(answer, reference),
            self.bert.similarity(
                kata_to_hira(to_katakana(answer)), kata_to_hira(to_katakana(reference))
            ),
        )
        return min(form, meaning)


@cache
def engine():
    """The configured engine; falls back to kana similarity if the model can't load."""
    try:
        return import_string(settings.CERT_SIMILARITY)()
    except VoiceUnavailable:
        return KanaSimilarity()


def best_similarity(answer: str, references: list[str]) -> tuple[float, str]:
    scorer = engine()
    return max((scorer.similarity(answer, ref), ref) for ref in references)


def points_for(similarity: float) -> float:
    """Full point at or above CERT_FULL_CREDIT, half at or above CERT_HALF_CREDIT."""
    if similarity >= settings.CERT_FULL_CREDIT:
        return 1.0
    if similarity >= settings.CERT_HALF_CREDIT:
        return 0.5
    return 0.0
