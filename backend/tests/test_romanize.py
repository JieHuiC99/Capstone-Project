"""Romaji and romaja under conversation replies (FR-UI-01, 5 Dec feedback)."""

import pytest

from core import languages, romanize


@pytest.mark.parametrize(
    ("kana", "roman"),
    [
        ("きょう", "kyou"),
        ("がっこう", "gakkou"),
        ("ちょっと", "chotto"),
        ("まっちゃ", "matcha"),
        ("コーヒー", "koohii"),
        ("しんぶん", "shinbun"),
        ("ほんや", "hon'ya"),
        ("しゃしん", "shashin"),
        ("ファン", "fan"),
        ("こんにちは", "konnichiwa"),
    ],
)
def test_FR_UI_01_japanese_hepburn(kana, roman):
    assert romanize.ja(kana) == roman


def test_FR_UI_01_japanese_particles_read_as_spoken():
    assert romanize.ja("は", particle=True) == "wa"
    assert romanize.ja("へ", particle=True) == "e"
    assert romanize.ja("を", particle=True) == "o"
    assert romanize.ja("は") == "ha"


@pytest.mark.parametrize(
    ("hangul", "roman"),
    [
        ("안녕하세요", "annyeonghaseyo"),
        ("감사합니다", "gamsahamnida"),  # nasalisation ㅂ+ㄴ
        ("한국어", "hangugeo"),  # linking
        ("읽어요", "ilgeoyo"),  # double final
        ("없어요", "eopseoyo"),
        ("좋아요", "joayo"),  # silent ㅎ
        ("좋다", "jota"),  # ㅎ + ㄷ
        ("신라", "silla"),  # ㄴ + ㄹ
        ("학교", "hakgyo"),
        ("몇 명이에요?", "myeot myeongieyo?"),
    ],
)
def test_FR_UI_01_korean_revised_romanization(hangul, roman):
    assert romanize.ko(hangul) == roman


def test_FR_UI_01_tokens_carry_the_romanization():
    ko = languages.get("ko").tokens("한국어를 공부해요.")
    assert [t["romanized"] for t in ko] == ["hangugeoreul", "gongbuhaeyo"]
    ja = languages.get("ja").tokens("今日は雨です。")
    assert "kyou" in [t["romanized"] for t in ja]
    assert "wa" in [t["romanized"] for t in ja]


@pytest.mark.django_db
def test_FR_UI_01_romanization_is_saved_per_course(client_for):
    import uuid

    client = client_for(uuid.uuid4())
    assert client.get("/api/me/").data["romanization"] == {}
    response = client.patch("/api/me/", {"romanization": {"ko": True}}, format="json")
    assert response.status_code == 200
    client.patch("/api/me/", {"romanization": {"ja": False}}, format="json")
    # Changing one course keeps the others.
    assert client.get("/api/me/").data["romanization"] == {"ko": True, "ja": False}


@pytest.mark.django_db
@pytest.mark.parametrize("bad", [{"en": True}, {"ko": "yes"}, ["ko"]])
def test_FR_UI_01_romanization_rejects_unknown_courses(client_for, bad):
    import uuid

    response = client_for(uuid.uuid4()).patch("/api/me/", {"romanization": bad}, format="json")
    assert response.status_code == 400
