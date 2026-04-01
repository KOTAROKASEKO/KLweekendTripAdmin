import { readFileSync } from "fs";
import { isAbsolute, join } from "path";
import admin from "firebase-admin";

function assertServiceAccountJson(
  parsed: unknown,
  label: string,
): admin.ServiceAccount {
  if (!parsed || typeof parsed !== "object") {
    throw new Error(`${label} must be a JSON object. ${CREDENTIALS_HELP}`);
  }
  const o = parsed as Record<string, unknown>;
  const projectId = o.project_id ?? o.projectId;
  const clientEmail = o.client_email ?? o.clientEmail;
  const privateKey = o.private_key ?? o.privateKey;
  if (
    typeof projectId !== "string" ||
    typeof clientEmail !== "string" ||
    typeof privateKey !== "string"
  ) {
    throw new Error(
      `${label} must include project_id, client_email, and private_key. ${CREDENTIALS_HELP}`,
    );
  }
  return parsed as admin.ServiceAccount;
}

const CREDENTIALS_HELP =
  "Add one of: (1) FIREBASE_SERVICE_ACCOUNT_JSON in .env.local with the full service account JSON on one line from Firebase Console → Project settings → Service accounts → Generate new private key, " +
  "(2) FIREBASE_SERVICE_ACCOUNT_PATH pointing at that JSON file (e.g. ./serviceAccount.json outside git), " +
  "(3) GOOGLE_APPLICATION_CREDENTIALS=/absolute/path/to/key.json, or " +
  "(4) run: gcloud auth application-default login";

function initAdmin(): typeof admin {
  if (admin.apps.length > 0) {
    return admin;
  }

  const inline = process.env.FIREBASE_SERVICE_ACCOUNT_JSON?.trim();
  if (inline) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(inline);
    } catch {
      throw new Error(
        `FIREBASE_SERVICE_ACCOUNT_JSON is not valid JSON. ${CREDENTIALS_HELP}`,
      );
    }
    const cred = assertServiceAccountJson(parsed, "FIREBASE_SERVICE_ACCOUNT_JSON");
    admin.initializeApp({
      credential: admin.credential.cert(cred),
    });
    return admin;
  }

  const filePath = process.env.FIREBASE_SERVICE_ACCOUNT_PATH?.trim();
  if (filePath) {
    const resolved = isAbsolute(filePath) ? filePath : join(process.cwd(), filePath);
    let parsed: unknown;
    try {
      parsed = JSON.parse(readFileSync(resolved, "utf8"));
    } catch {
      throw new Error(
        `Could not read or parse FIREBASE_SERVICE_ACCOUNT_PATH (${resolved}). ${CREDENTIALS_HELP}`,
      );
    }
    const cred = assertServiceAccountJson(
      parsed,
      `File ${resolved}`,
    );
    admin.initializeApp({
      credential: admin.credential.cert(cred),
    });
    return admin;
  }

  admin.initializeApp();
  return admin;
}

export function getFirestore() {
  return initAdmin().firestore();
}

export function formatAdminCredentialError(message: string): string {
  if (
    message.includes("Could not load the default credentials") ||
    message.includes("application default credentials")
  ) {
    return `Firebase Admin has no usable credentials. ${CREDENTIALS_HELP}`;
  }
  return message;
}
