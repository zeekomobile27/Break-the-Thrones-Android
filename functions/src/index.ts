import { onCall, HttpsError } from "firebase-functions/v2/https";
import { validateCompetitiveResultRequest, competitiveExecutionEnabled } from "./security";
import { getApps, initializeApp } from "firebase-admin/app";
import { getFirestore, FieldValue } from "firebase-admin/firestore";
import { applyVerifiedReward, validServerOperation } from "./domain/reward";

if (getApps().length === 0) initializeApp();
const adminDb = getFirestore();

/**
 * Future server boundary for competitive outcomes. The callable is deployed only after
 * Blaze is explicitly enabled and a deterministic server combat resolver is reviewed.
 * It intentionally writes nothing and rejects all match claims in this Spark release.
 */
export const submitCompetitiveResult = onCall({ region: "europe-west1", enforceAppCheck: true }, async (request) => {
  if (!request.auth) throw new HttpsError("unauthenticated", "Sign-in is required.");
  const problem = validateCompetitiveResultRequest(request.data ?? {});
  if (problem) throw new HttpsError("invalid-argument", problem);
  if (!competitiveExecutionEnabled) {
    throw new HttpsError("failed-precondition", "Competitive matches are disabled until server-authoritative resolution is enabled.");
  }
  // Deliberately no client result is accepted as authoritative. Implement the reviewed
  // deterministic resolver and an idempotent server transaction before enabling this.
  throw new HttpsError("failed-precondition", "No authoritative match resolver is installed.");
});

/**
 * Trusted noncompetitive operation processor. Clients supply only an opaque operation ID;
 * an Admin-only verified operation is the sole source of reward values. Production rules
 * deny client access to both trusted collections. This endpoint is intended for Emulator
 * verification and future Blaze deployment after operational review.
 */
export const claimVerifiedOperation = onCall({ region: "europe-west1", enforceAppCheck: true }, async (request) => {
  if (!request.auth) throw new HttpsError("unauthenticated", "Sign-in is required.");
  const uid = request.auth.uid;
  const operationId = request.data?.operationId;
  if (typeof operationId !== "string" || !/^[A-Za-z0-9_-]{16,64}$/.test(operationId)) {
    throw new HttpsError("invalid-argument", "Invalid operation id.");
  }
  const operationRef = adminDb.doc(`trustedOperations/${uid}/pending/${operationId}`);
  const playerRef = adminDb.doc(`trustedPlayers/${uid}`);
  try {
    return await adminDb.runTransaction(async (tx) => {
      const [operationSnap, playerSnap] = await Promise.all([tx.get(operationRef), tx.get(playerRef)]);
      if (!operationSnap.exists || !playerSnap.exists) throw new HttpsError("failed-precondition", "Verified operation or trusted player state is missing.");
      const operation = operationSnap.data();
      const player = playerSnap.data();
      if (operation?.status === "consumed") return { alreadyApplied: true, revision: player?.revision ?? 0 };
      if (!validServerOperation(operation)) throw new HttpsError("failed-precondition", "Operation was not verified by the server.");
      const revision = player?.revision;
      const resources = player?.resources;
      if (!Number.isSafeInteger(revision) || revision < 1 || !resources ||
          ![resources.gold, resources.iron, resources.wheat].every((value) => Number.isSafeInteger(value) && value >= 0 && value <= 1_000_000_000)) {
        throw new HttpsError("failed-precondition", "Trusted player state is invalid.");
      }
      let nextResources;
      try { nextResources = applyVerifiedReward(resources, operation.reward); }
      catch { throw new HttpsError("failed-precondition", "Verified reward exceeds safe limits."); }
      tx.update(operationRef, { status: "consumed", consumedAt: FieldValue.serverTimestamp() });
      tx.update(playerRef, { resources: nextResources, revision: revision + 1, updatedAt: FieldValue.serverTimestamp() });
      return { alreadyApplied: false, revision: revision + 1 };
    });
  } catch (error) {
    if (error instanceof HttpsError) throw error;
    throw new HttpsError("aborted", "The verified operation could not be applied.");
  }
});
