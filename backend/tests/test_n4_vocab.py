"""JLPT N4 vocabulary cards (FR-CONT-01): a learner at N4 gets N4 words."""

import uuid

import pytest
from django.core.management import call_command

from accounts.models import Profile
from learning.models import Card, Item
from learning.scheduling import introduce_new_cards

pytestmark = pytest.mark.django_db


def test_FR_CONT_01_n4_words_are_seeded_with_provenance_and_idempotent():
    call_command("seed_n5")
    call_command("seed_n4")
    n4 = Item.objects.filter(level="N4", added_by__isnull=True)
    count = n4.count()
    assert count > 600  # 668 listed, minus the few already at N5
    assert all(i.source and i.licence for i in n4)
    call_command("seed_n4")
    assert n4.count() == count
    n5_words = set(Item.objects.filter(level="N5").values_list("content__expression", flat=True))
    assert not n5_words & set(n4.values_list("content__expression", flat=True))


def test_FR_CONT_01_a_learner_at_n4_gets_n4_cards():
    call_command("seed_n5")
    call_command("seed_n4")
    profile = Profile.objects.create(user_id=uuid.uuid4(), level="N4")
    introduce_new_cards(profile)
    levels = set(Card.objects.filter(user=profile).values_list("item__level", flat=True))
    assert levels == {"N4"}
