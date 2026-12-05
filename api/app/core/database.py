import os
from functools import lru_cache
from supabase import ClientOptions, create_client
from dotenv import load_dotenv

load_dotenv()

SUPABASE_URL = os.getenv("SUPABASE_URL")
SUPABASE_KEY = os.getenv("SUPABASE_KEY")

if not SUPABASE_URL or not SUPABASE_KEY:
    raise ValueError("Thieu bien moi truong SUPABASE_URL hoac SUPABASE_KEY trong .env")

def client_for(key):
    return create_client(
        SUPABASE_URL, key,
        options=ClientOptions(
            auto_refresh_token=False, persist_session=False,
            postgrest_client_timeout=5, storage_client_timeout=10,
        ),
    )


supabase = client_for(SUPABASE_KEY)


@lru_cache(maxsize=1)
def service_client():
    return client_for(os.environ["SUPABASE_SERVICE_ROLE_KEY"])
