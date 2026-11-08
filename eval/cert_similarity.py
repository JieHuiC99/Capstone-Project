"""Free-text answer scoring vs human judgement (FR-CERT-02).

Compares three automatic similarity measures for translation answers:

* bert   - Japanese Sentence-BERT cosine similarity (sonoisa/sentence-bert-base-ja-mean-tokens-v2)
* kana   - 1 - kana-normalised CER (backend/voice/kana.py)
* hybrid - min(kana, max(bert raw, bert on hiragana)), the app's default

Two data sets:

* a built-in probe set of developer-written answers (correct, all-kana, particle
  error, tense error, negation, wrong noun, paraphrase, unrelated), always run;
  this shows how each measure behaves, not how well it agrees with people;
* eval/data/cert_similarity_labels.csv (answer, reference, human_score 0-5),
  scored by the developer without looking at the automatic scores. When it
  exists, Spearman's rank correlation with the human scores is reported for
  each measure.

Usage (backend venv with requirements-voice.txt):  python eval/cert_similarity.py
Outputs: eval/results/cert_similarity_probe.csv, eval/results/cert_similarity.csv
"""

import csv
import datetime as dt
import os
import sys
from pathlib import Path

REPO = Path(__file__).resolve().parents[1]
DATA = REPO / "eval" / "data" / "cert_similarity_labels.csv"
RESULTS = REPO / "eval" / "results"
sys.path.insert(0, str(REPO / "backend"))
os.environ.setdefault("DJANGO_SETTINGS_MODULE", "config.settings")
os.environ.setdefault("DJANGO_SECRET_KEY", "eval-only")

import django  # noqa: E402

django.setup()

from cert.similarity import BertSimilarity, KanaSimilarity, points_for  # noqa: E402
from voice.kana import kata_to_hira, to_katakana  # noqa: E402

PROBES = [
    ("私は毎日学校に行きます。", "私は毎日学校に行きます。", "correct"),
    ("私は毎日学校に行きます。", "わたしはまいにちがっこうにいきます", "correct, all kana"),
    ("私は毎日学校に行きます。", "まいにち がっこうへ いきます", "correct, kana, subject dropped"),
    ("私は毎日学校に行きます。", "私は毎日学校で行きます", "particle error"),
    ("私は毎日学校に行きます。", "私は毎日会社に行きます", "wrong noun"),
    ("私は毎日学校に行きます。", "私は毎日学校に行きません", "negation"),
    ("私は毎日学校に行きます。", "学校", "fragment"),
    ("私は毎日学校に行きます。", "猫が好きです", "unrelated"),
    ("昨日友達と映画を見ました。", "きのうともだちとえいがをみました", "correct, all kana"),
    ("昨日友達と映画を見ました。", "昨日友達と映画を見ます", "tense error"),
    ("昨日友達と映画を見ました。", "昨日家族と映画を見ました", "wrong noun"),
    ("昨日友達と映画を見ました。", "友達と映画を見ました", "time word dropped"),
    ("雨が降ったら、家にいます。", "あめがふったら、いえにいます", "correct, all kana"),
    ("雨が降ったら、家にいます。", "雨が降ったら家に帰ります", "different verb"),
    ("雨が降ったら、家にいます。", "雨が降らなかったら家にいます", "negated condition"),
    ("雨が降ったら、家にいます。", "雨なら家にいます", "valid paraphrase"),
]


def spearman(xs, ys):
    def ranks(values):
        order = sorted(range(len(values)), key=lambda i: values[i])
        result = [0.0] * len(values)
        i = 0
        while i < len(order):
            j = i
            while j + 1 < len(order) and values[order[j + 1]] == values[order[i]]:
                j += 1
            for k in range(i, j + 1):
                result[order[k]] = (i + j) / 2 + 1
            i = j + 1
        return result

    rx, ry = ranks(xs), ranks(ys)
    mx, my = sum(rx) / len(rx), sum(ry) / len(ry)
    cov = sum((a - mx) * (b - my) for a, b in zip(rx, ry, strict=True))
    sx = sum((a - mx) ** 2 for a in rx) ** 0.5
    sy = sum((b - my) ** 2 for b in ry) ** 0.5
    return cov / (sx * sy) if sx and sy else float("nan")


def main():
    bert, kana = BertSimilarity(), KanaSimilarity()

    def measures(answer, reference):
        raw = bert.similarity(answer, reference)
        hira = bert.similarity(kata_to_hira(to_katakana(answer)), kata_to_hira(to_katakana(reference)))
        form = kana.similarity(answer, reference)
        return {"bert": raw, "kana": form, "hybrid": min(form, max(raw, hira))}

    meta = {"model": bert.model_id, "date": dt.date.today().isoformat()}
    RESULTS.mkdir(parents=True, exist_ok=True)
    probe_rows = []
    for reference, answer, case in PROBES:
        m = measures(answer, reference)
        probe_rows.append(
            {"case": case, "reference": reference, "answer": answer,
             **{k: round(v, 3) for k, v in m.items()},
             "hybrid_points": points_for(m["hybrid"]), **meta}
        )  # fmt: skip
        print(f"{case:30} bert {m['bert']:.2f} kana {m['kana']:.2f} hybrid {m['hybrid']:.2f}")
    with (RESULTS / "cert_similarity_probe.csv").open("w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=list(probe_rows[0]))
        writer.writeheader()
        writer.writerows(probe_rows)
    print("Wrote eval/results/cert_similarity_probe.csv")

    if not DATA.exists():
        print(f"No human labels yet ({DATA.relative_to(REPO)}); correlation skipped.")
        return
    with DATA.open(encoding="utf-8") as f:
        labelled = [r for r in csv.DictReader(f) if r.get("human_score", "").strip()]
    if len(labelled) < 5:
        print("Fewer than 5 labelled answers; correlation skipped.")
        return
    human = [float(r["human_score"]) for r in labelled]
    scored = [measures(r["answer"], r["reference"]) for r in labelled]
    rows = [
        {"measure": name, "n": len(labelled),
         "spearman_rho": round(spearman([s[name] for s in scored], human), 3), **meta}
        for name in ("bert", "kana", "hybrid")
    ]  # fmt: skip
    with (RESULTS / "cert_similarity.csv").open("w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=list(rows[0]))
        writer.writeheader()
        writer.writerows(rows)
    for row in rows:
        print(f"{row['measure']:7} Spearman rho = {row['spearman_rho']} (n={row['n']})")
    print("Wrote eval/results/cert_similarity.csv")


if __name__ == "__main__":
    main()
