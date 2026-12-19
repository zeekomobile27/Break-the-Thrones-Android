// The old direct override would bypass the reviewed schedule, notice window and publication history.
console.error('Direct calendar writes are disabled. Use npm run admin:operations -- calendar-draft REALM ID REV FILE.json, then calendar-approve REALM ID with a separate reviewer.');
process.exitCode=1;
