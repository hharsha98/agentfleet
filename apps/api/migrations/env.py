import asyncio
from logging.config import fileConfig

from sqlalchemy import pool
from sqlalchemy.engine import Connection
from sqlalchemy.ext.asyncio import create_async_engine

from alembic import context

# this is the Alembic Config object, which provides
# access to the values within the .ini file in use.
config = context.config

# Interpret the config file for Python logging.
# This line sets up loggers basically.
if config.config_file_name is not None:
    fileConfig(config.config_file_name)

# Our app's models drive autogenerate; the DB URL comes from settings/.env
# so it is never duplicated in alembic.ini.
from app.config import get_settings
from app.database_url import settings_prepared_url
from app.models import Base
import app.lab_models  # noqa: F401  (registers the lab tables on Base.metadata)

_settings = get_settings()
_prepared_url = settings_prepared_url()
# Never config.set_main_option("sqlalchemy.url", ...): Alembic.ini uses
# ConfigParser interpolation (%(here)s). SQLAlchemy's render_as_string
# percent-encodes passwords containing /, %, @ — that becomes
# `ValueError: invalid interpolation syntax` and `RUN_MIGRATIONS_ON_BOOT`
# dies before uvicorn starts.
target_metadata = Base.metadata

# Cloudflare/Supabase: DATABASE_SCHEMA=agentfleet. Local compose stays `public`
# (None here so Alembic uses the connection default, matching existing DBs).
_VERSION_TABLE_SCHEMA = (
    None
    if (_settings.database_schema or "public").strip() in ("", "public")
    else _settings.database_schema.strip()
)

# Tables created OUTSIDE Alembic (LangGraph's AsyncPostgresSaver manages its own
# `checkpoint*` tables via setup(); `analytics_*` are seeded demo data). They are
# not in Base.metadata, so autogenerate would propose dropping them on every new
# migration. Ignore them here so `--autogenerate` never touches them.
_EXTERNAL_TABLE_PREFIXES = ("checkpoint", "analytics_")


def _include_object(obj, name, type_, reflected, compare_to):
    if type_ == "table" and name and name.startswith(_EXTERNAL_TABLE_PREFIXES):
        return False
    return True

# other values from the config, defined by the needs of env.py,
# can be acquired:
# my_important_option = config.get_main_option("my_important_option")
# ... etc.


def run_migrations_offline() -> None:
    """Run migrations in 'offline' mode.

    This configures the context with just a URL
    and not an Engine, though an Engine is acceptable
    here as well.  By skipping the Engine creation
    we don't even need a DBAPI to be available.

    Calls to context.execute() here emit the given string to the
    script output.

    """
    url = _prepared_url.sqlalchemy_url
    context.configure(
        url=url,
        target_metadata=target_metadata,
        literal_binds=True,
        dialect_opts={"paramstyle": "named"},
        include_object=_include_object,
        version_table_schema=_VERSION_TABLE_SCHEMA,
    )

    with context.begin_transaction():
        context.run_migrations()


def do_run_migrations(connection: Connection) -> None:
    context.configure(
        connection=connection,
        target_metadata=target_metadata,
        include_object=_include_object,
        version_table_schema=_VERSION_TABLE_SCHEMA,
    )

    with context.begin_transaction():
        context.run_migrations()


async def run_async_migrations() -> None:
    """In this scenario we need to create an Engine
    and associate a connection with the context.

    """

    connectable = create_async_engine(
        _prepared_url.sqlalchemy_url,
        poolclass=pool.NullPool,
        connect_args=_prepared_url.connect_args,
    )

    async with connectable.connect() as connection:
        await connection.run_sync(do_run_migrations)

    await connectable.dispose()


def run_migrations_online() -> None:
    """Run migrations in 'online' mode."""

    asyncio.run(run_async_migrations())


if context.is_offline_mode():
    run_migrations_offline()
else:
    run_migrations_online()
