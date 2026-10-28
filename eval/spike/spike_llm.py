"""Dialogue-model latency on CPU: HF Transformers vs Ollama (llama.cpp, quantised).

Each model replies to the same 5 short learner messages, twice (10 samples),
after one warm-up reply. Replies are capped at MAX_TOKENS new tokens, roughly
one or two short sentences, which is what a voice turn needs.
Outputs:
  eval/results/spike_llm.csv          latency per model (median, p90)
  eval/results/spike_llm_replies.csv  replies, for the developer to rate quality
"""

import statistics
import time

import requests

from common import hardware, rss_mb, write_csv

MAX_TOKENS = 48
OLLAMA = "http://127.0.0.1:11434"
SYSTEM = (
    "あなたはJLPT N5の学習者のための、やさしい日本語の会話パートナーです。"
    "N5レベルの簡単な日本語で、短い一、二文で答えてください。"
)
LEARNER_MESSAGES = [
    "こんにちは！はじめまして。",
    "週末に映画を見ました。",
    "日本の食べ物が好きです。",
    "明日、東京に行きます。",
    "日本語の勉強は難しいです。",
]


def ollama_reply(model: str, text: str) -> str:
    response = requests.post(
        f"{OLLAMA}/api/chat",
        json={
            "model": model,
            "messages": [{"role": "system", "content": SYSTEM}, {"role": "user", "content": text}],
            "stream": False,
            "options": {"num_predict": MAX_TOKENS, "temperature": 0.7, "seed": 1},
        },
        timeout=300,
    )
    response.raise_for_status()
    return response.json()["message"]["content"].strip()


def transformers_backend(model_id: str):
    from transformers import AutoModelForCausalLM, AutoTokenizer

    tokenizer = AutoTokenizer.from_pretrained(model_id)
    model = AutoModelForCausalLM.from_pretrained(model_id)  # float32 on CPU

    def reply(text: str) -> str:
        messages = [{"role": "system", "content": SYSTEM}, {"role": "user", "content": text}]
        inputs = tokenizer.apply_chat_template(
            messages, add_generation_prompt=True, return_tensors="pt", return_dict=True
        )
        output = model.generate(**inputs, max_new_tokens=MAX_TOKENS, do_sample=False)
        new_tokens = output[0][inputs["input_ids"].shape[1] :]
        return tokenizer.decode(new_tokens, skip_special_tokens=True).strip()

    return reply


def benchmark(label: str, runtime: str, load, reply_fn_factory):
    start = time.perf_counter()
    reply = reply_fn_factory()
    load()  # e.g. force Ollama to load the model into memory
    cold_ms = round((time.perf_counter() - start) * 1000, 1)

    reply(LEARNER_MESSAGES[0])  # warm-up
    samples, replies = [], []
    for pass_no in range(2):
        for text in LEARNER_MESSAGES:
            t0 = time.perf_counter()
            answer = reply(text)
            ms = round((time.perf_counter() - t0) * 1000, 1)
            samples.append(ms)
            if pass_no == 0:
                replies.append({"model": label, "learner": text, "reply": answer, "latency_ms": ms})
    samples.sort()
    row = {
        "model": label,
        "runtime": runtime,
        "max_new_tokens": MAX_TOKENS,
        "cold_start_ms": cold_ms,
        "median_ms": round(statistics.median(samples), 1),
        "p90_ms": samples[int(0.9 * (len(samples) - 1))],
        "n": len(samples),
        "process_rss_mb": rss_mb(),
        **hardware(),
    }
    print(row)
    return row, replies


def main():
    rows, all_replies = [], []

    for model in ["qwen2.5:1.5b", "qwen2.5:3b"]:
        row, replies = benchmark(
            model,
            "ollama (llama.cpp, Q4_K_M)",
            load=lambda m=model: ollama_reply(m, "はい"),
            reply_fn_factory=lambda m=model: lambda text: ollama_reply(m, text),
        )
        rows.append(row)
        all_replies += replies

    model_id = "Qwen/Qwen2.5-0.5B-Instruct"
    row, replies = benchmark(
        model_id,
        "transformers (PyTorch fp32)",
        load=lambda: None,
        reply_fn_factory=lambda: transformers_backend(model_id),
    )
    rows.append(row)
    all_replies += replies

    write_csv("spike_llm.csv", rows)
    write_csv("spike_llm_replies.csv", all_replies)


if __name__ == "__main__":
    main()
