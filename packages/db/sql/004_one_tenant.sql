-- A user is in one tenant at most. This fails, and changes nothing, if
-- someone is in two: remove one of their memberships first.
DROP INDEX auth."member_userId_idx";
CREATE UNIQUE INDEX "member_userId_idx" ON auth."member" ("userId");
