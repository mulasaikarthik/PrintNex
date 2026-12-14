# Supabase migrations

Empty in Stage 1: the print engine runs fully locally and needs no database.

Stage 2 adds the schema (shops, print requests, files, subscriptions) here as
timestamped SQL files (`YYYYMMDDHHMMSS_description.sql`) with row level
security enabled on every table and private storage buckets.
