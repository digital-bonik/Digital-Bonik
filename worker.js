
const PROJECT_ID = "digital-bonik";
const BASE = `https://firestore.googleapis.com/v1/projects/${PROJECT_ID}/databases/(default)/documents`;
const TOKEN_URL = "https://oauth2.googleapis.com/token";

let cachedToken = null;
let tokenExpiry = 0;

export default {
  async fetch(request, env) {
    const cors = {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type, Authorization"
    };

    const reply = (data, status = 200) =>
      Response.json(data, { status, headers: cors });

    if (request.method === "OPTIONS") {
      return new Response(null, { headers: cors });
    }

    try {
      const url = new URL(request.url);
      const path = url.pathname;

      const auth = request.headers.get("Authorization") || "";

      const paymentAuth =
        auth === `Bearer ${env.PAYMENT_APP_API_KEY}`;

      const gatewayAuth =
        auth === `Bearer ${env.GATEWAY_API_KEY}`;

      // Firebase Authentication
      const firebaseToken = await getFirebaseToken(env);

      // 1. CREATE PAYMENT REQUEST
      if (path === "/payment/create" && request.method === "POST") {
        if (!paymentAuth) return reply({ error: "Unauthorized" }, 401);

        const body = await request.json();

        const required = [
          "paymentMethod",
          "amount",
          "senderNumber",
          "receiverNumber",
          "transactionId",
          "userId",
          "orderId"
        ];

        for (const key of required) {
          if (body[key] === undefined || body[key] === "") {
            return reply({ error: `Missing ${key}` }, 400);
          }
        }

        const amount = Number(body.amount);

        if (!Number.isFinite(amount) || amount <= 0) {
          return reply({ error: "Invalid amount" }, 400);
        }

        const requestId = crypto.randomUUID();

        const payment = {
          requestId,
          paymentMethod: String(body.paymentMethod),
          amount,
          senderNumber: String(body.senderNumber),
          receiverNumber: String(body.receiverNumber),
          transactionId: String(body.transactionId),
          userId: String(body.userId),
          orderId: String(body.orderId),
          createdTime: new Date().toISOString(),
          status: "pending",
          verifiedAt: null,
          gatewayDeviceId: null,
          failureReason: null
        };

        const result = await fetch(
          `${BASE}/paymentRequests?documentId=${requestId}`,
          {
            method: "POST",
            headers: firebaseHeaders(firebaseToken),
            body: JSON.stringify({
              fields: encodeFields(payment)
            })
          }
        );

        if (!result.ok) {
          return reply({
            error: "Firebase save failed",
            details: await result.text()
          }, 502);
        }

        return reply({
          success: true,
          requestId,
          status: "pending"
        }, 201);
      }

      // 2. GATEWAY GET PENDING REQUESTS
      if (path === "/gateway/pending" && request.method === "GET") {
        if (!gatewayAuth) return reply({ error: "Unauthorized" }, 401);

        const result = await fetch(
          `${BASE}:runQuery`,
          {
            method: "POST",
            headers: firebaseHeaders(firebaseToken),
            body: JSON.stringify({
              structuredQuery: {
                from: [{ collectionId: "paymentRequests" }],
                where: {
                  fieldFilter: {
                    field: { fieldPath: "status" },
                    op: "EQUAL",
                    value: { stringValue: "pending" }
                  }
                },
                limit: 50
              }
            })
          }
        );

        if (!result.ok) {
          return reply({ error: "Firebase query failed" }, 502);
        }

        const rows = await result.json();

        const payments = rows
          .filter(row => row.document)
          .map(row => ({
            ...decodeFields(row.document.fields),
            requestId: row.document.name.split("/").pop()
          }));

        return reply({
          success: true,
          count: payments.length,
          payments
        });
      }

      // 3. VERIFY PAYMENT
      if (path === "/gateway/verify" && request.method === "POST") {
        if (!gatewayAuth) return reply({ error: "Unauthorized" }, 401);

        const body = await request.json();

        const {
          requestId,
          paymentMethod,
          amount,
          senderNumber,
          receiverNumber,
          transactionId,
          gatewayDeviceId
        } = body;

        if (
          !requestId || !paymentMethod || !amount ||
          !senderNumber || !receiverNumber ||
          !transactionId || !gatewayDeviceId
        ) {
          return reply({ error: "Missing verification information" }, 400);
        }

        const docURL =
          `${BASE}/paymentRequests/${encodeURIComponent(requestId)}`;

        const getResult = await fetch(docURL, {
          headers: firebaseHeaders(firebaseToken)
        });

        if (!getResult.ok) {
          return reply({ error: "Payment request not found" }, 404);
        }

        const document = await getResult.json();
        const saved = decodeFields(document.fields);

        if (saved.status === "success") {
          return reply({
            success: true,
            status: "success",
            message: "Already verified"
          });
        }

        if (saved.status !== "pending") {
          return reply({ error: "Request is not pending" }, 409);
        }

        // Match received SMS data with saved request
        const matched =
          saved.paymentMethod === paymentMethod &&
          Number(saved.amount) === Number(amount) &&
          saved.senderNumber === String(senderNumber) &&
          saved.receiverNumber === String(receiverNumber) &&
          saved.transactionId === String(transactionId);

        if (!matched) {
          return reply({
            success: false,
            status: "pending",
            message: "Payment information does not match"
          }, 409);
        }

        // Duplicate transaction protection
        const hash = await sha256(
          `${paymentMethod}:${transactionId}`
        );

        const ledger = await fetch(
          `${BASE}/verifiedTransactions?documentId=${hash}`,
          {
            method: "POST",
            headers: firebaseHeaders(firebaseToken),
            body: JSON.stringify({
              fields: encodeFields({
                requestId,
                transactionId,
                paymentMethod,
                verifiedAt: new Date().toISOString()
              })
            })
          }
        );

        if (ledger.status === 409) {
          return reply({
            success: false,
            error: "Transaction already used"
          }, 409);
        }

        if (!ledger.ok) {
          return reply({ error: "Transaction check failed" }, 502);
        }

        // Update payment status
        const verifiedAt = new Date().toISOString();

        const update = await fetch(
          `${docURL}?updateMask.fieldPaths=status&updateMask.fieldPaths=verifiedAt&updateMask.fieldPaths=gatewayDeviceId&updateMask.fieldPaths=failureReason`,
          {
            method: "PATCH",
            headers: firebaseHeaders(firebaseToken),
            body: JSON.stringify({
              fields: encodeFields({
                status: "success",
                verifiedAt,
                gatewayDeviceId,
                failureReason: null
              })
            })
          }
        );

        if (!update.ok) {
          return reply({ error: "Status update failed" }, 502);
        }

        return reply({
          success: true,
          requestId,
          status: "success",
          verifiedAt
        });
      }

      // 4. CHECK PAYMENT STATUS
      if (
        path.startsWith("/payment/status/") &&
        request.method === "GET"
      ) {
        if (!paymentAuth) return reply({ error: "Unauthorized" }, 401);

        const requestId = path.split("/").pop();

        if (!requestId) {
          return reply({ error: "Request ID required" }, 400);
        }

        const result = await fetch(
          `${BASE}/paymentRequests/${encodeURIComponent(requestId)}`,
          {
            headers: firebaseHeaders(firebaseToken)
          }
        );

        if (!result.ok) {
          return reply({ error: "Request not found" }, 404);
        }

        const doc = await result.json();
        const data = decodeFields(doc.fields);

        return reply({
          success: true,
          requestId,
          status: data.status,
          amount: data.amount,
          verifiedAt: data.verifiedAt
        });
      }

      return reply({ error: "Endpoint not found" }, 404);

    } catch (error) {
      return reply({
        error: "Internal server error"
      }, 500);
    }
  }
};

// Firebase OAuth access token
async function getFirebaseToken(env) {
  if (cachedToken && Date.now() < tokenExpiry) {
    return cachedToken;
  }

  const email = env.FIREBASE_CLIENT_EMAIL;
  const privateKey = env.FIREBASE_PRIVATE_KEY;

  if (!email || !privateKey) {
    throw new Error("Firebase credentials missing");
  }

  const now = Math.floor(Date.now() / 1000);

  const header = b64url(JSON.stringify({
    alg: "RS256",
    typ: "JWT"
  }));

  const claim = b64url(JSON.stringify({
    iss: email,
    scope: "https://www.googleapis.com/auth/datastore",
    aud: TOKEN_URL,
    iat: now,
    exp: now + 3600
  }));

  const unsigned = `${header}.${claim}`;

  const pem = privateKey
    .replace(/-----BEGIN PRIVATE KEY-----/g, "")
    .replace(/-----END PRIVATE KEY-----/g, "")
    .replace(/\s/g, "");

  const binary = Uint8Array.from(
    atob(pem),
    c => c.charCodeAt(0)
  );

  const key = await crypto.subtle.importKey(
    "pkcs8",
    binary,
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["sign"]
  );

  const signature = await crypto.subtle.sign(
    "RSASSA-PKCS1-v1_5",
    key,
    new TextEncoder().encode(unsigned)
  );

  const jwt = `${unsigned}.${b64url(signature)}`;

  const response = await fetch(TOKEN_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded"
    },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion: jwt
    })
  });

  if (!response.ok) {
    throw new Error("Firebase authentication failed");
  }

  const data = await response.json();

  cachedToken = data.access_token;
  tokenExpiry = Date.now() + (data.expires_in - 60) * 1000;

  return cachedToken;
}

function firebaseHeaders(token) {
  return {
    "Authorization": `Bearer ${token}`,
    "Content-Type": "application/json"
  };
}

function encodeFields(obj) {
  const fields = {};

  for (const [key, value] of Object.entries(obj)) {
    if (value === null) {
      fields[key] = { nullValue: null };
    } else if (typeof value === "number") {
      fields[key] = { doubleValue: value };
    } else if (typeof value === "boolean") {
      fields[key] = { booleanValue: value };
    } else {
      fields[key] = { stringValue: String(value) };
    }
  }

  return fields;
}

function decodeFields(fields) {
  const result = {};

  for (const [key, value] of Object.entries(fields || {})) {
    result[key] =
      value.stringValue ??
      value.doubleValue ??
      value.integerValue ??
      value.booleanValue ??
      value.nullValue ??
      null;
  }

  return result;
}

function b64url(value) {
  const bytes = typeof value === "string"
    ? new TextEncoder().encode(value)
    : new Uint8Array(value);

  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);

  return btoa(binary)
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

async function sha256(value) {
  const hash = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(value)
  );

  return [...new Uint8Array(hash)]
    .map(b => b.toString(16).padStart(2, "0"))
    .join("");
}
