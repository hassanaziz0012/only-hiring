#!/bin/bash
# usage: fix.sh N  -> resume writer with verifier PROBLEMS, then fresh verifier
set -u
N=$1; O=/home/hassan/Desktop/programming/onlyhiring/e2e-orch; DS=~/.claude/skills/opencode-deepseek/scripts/ds; R=/home/hassan/Desktop/programming/onlyhiring
WID=$(rg -o 'run (\d{4}-\d{4}-[0-9a-f]{4})' -r '$1' $O/w$N.out | head -1)
{ echo "A verifier checked your test and found these problems. Fix them, rerun until it passes, then run it twice more. Same rules as before. Then output the same 10-line summary."
  rg -A3 '^(MISSING|BREAK TEST|PROBLEMS):' $O/v$N.out; } > $O/f$N.txt
cp $O/v$N.out $O/v$N.prev.out
$DS resume -t 25 $WID - < $O/f$N.txt > $O/w$N.fix.out 2>&1; WE=$?
echo "== WRITER FIX exit $WE"; tail -n 10 $O/w$N.fix.out
[ $WE -ne 0 ] && exit $WE
$DS run -C $R -t 25 - < $O/v$N.txt > $O/v$N.out 2>&1; VE=$?
echo "== VERIFIER exit $VE"; tail -n 12 $O/v$N.out
echo "== STATUS"; cd $R && git status --short
