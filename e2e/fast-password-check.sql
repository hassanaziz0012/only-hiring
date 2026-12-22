-- Neon's proxy checks the password again on every query, and that costs 4096 rounds of hashing: half a second a query
-- on a slow laptop, enough to time tests out. One round is plenty for a throwaway database only this machine can reach.
set scram_iterations = 1;
alter role postgres password 'postgres';
