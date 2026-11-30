from alembic import context

import models  # noqa: F401  (registers the tables on Base.metadata)
from db import Base, engine


def include_object(obj, name, type_, reflected, compare_to):
    # Its DESC column is text to Alembic, which would call the index changed in every comparison.
    return name != "ix_tag_count"


with engine.connect() as connection:
    context.configure(
        connection=connection, target_metadata=Base.metadata, compare_type=True, include_object=include_object
    )
    with context.begin_transaction():
        context.run_migrations()
