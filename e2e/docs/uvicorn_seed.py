"""Starts the api's server like the image does, with a fixed seed for its random generator: the docs
tour's "random" quote and its quote of the day are then the same on every run, so the screenshots are
reproducible. Mounted and run by docker-compose.docs.yml only.

With 103 fixture quotes (e2e/docs/fixtures), this seed shows quotes the tour's screenshots were
reviewed with. A changed fixture set changes what is drawn: re-pick the seed, re-shoot, and update the
number in this sentence (tests/test_hand_lists.py compares it with the fixtures).
"""

import random

import uvicorn

random.seed(13623)
uvicorn.run('app:create_app', factory=True, host='0.0.0.0', port=8000, app_dir='.')  # the image's workdir
