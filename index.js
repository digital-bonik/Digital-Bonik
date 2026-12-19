
const PROJECT_ID = "digital-bonik";
const API_KEY = "AIzaSyAYrg_P_L_ZNbBzDkGLMApUg4rZiT_WG4";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization"
};

function response(data, status = 200) {
  return new Response(JSON.stringify(data, null, 2), {
    status,
    headers: {
      ...corsHeaders,
      "Content-Type": "application/json"
    }
  });
}

async function readBody(request) {
  try {
    return await request.json();
  } catch {
    return null;
  }
}

// API Health
function health() {
  return response({
    success: true,
    service: "Digital Bonik API",
    status: "online",
    project: PROJECT_ID,
    version: "1.0.0"
  });
}

// Firebase Connection Test
async function firebaseTest() {
  try {
    const res = await fetch(
      `https://firestore.googleapis.com/v1/projects/${PROJECT_ID}/databases/(default)/documents?key=${API_KEY}`
    );

    return response({
      success: res.ok,
      firebaseStatus: res.status,
      message: res.ok
        ? "Firebase connected"
        : "Firebase access failed"
    }, res.ok ? 200 : 502);

  } catch {
    return response({
      success: false,
      message: "Firebase connection error"
    }, 500);
  }
}

// Receive Payment Request
async function receivePayment(request) {
  const body = await readBody(request);

  if (!body) {
    return response({
      success: false,
      message: "Invalid JSON"
    }, 400);
  }

  const required = [
    "orderId",
    "amount",
    "transactionId",
    "senderNumber",
    "paymentMethod"
  ];

  for (const field of required) {
    if (body[field] === undefined || body[field] === null ||
        body[field] === "") {
      return response({
        success: false,
        message: `Missing field: ${field}`
      }, 400);
    }
  }

  if (
    !Number.isFinite(Number(body.amount)) ||
    Number(body.amount) <= 0
  ) {
    return response({
      success: false,
      message: "Invalid payment amount"
    }, 400);
  }

  return response({
    success: true,
    status: "RECEIVED",
    message: "Payment request received",
    orderId: body.orderId,
    transactionId: body.transactionId,
    verification: "PENDING"
  }, 202);
}

// Payment Verification
async function verifyPayment(request) {
  const body = await readBody(request);

  if (!body || !body.orderId || !body.transactionId) {
    return response({
      success: false,
      status: "INVALID_REQUEST",
      message: "Order ID and Transaction ID required"
    }, 400);
  }

  return response({
    success: false,
    status: "NOT_VERIFIED",
    orderId: body.orderId,
    message: "Official payment verification provider is not connected yet"
  }, 501);
}

// Payment Status
function paymentStatus(url) {
  const orderId = url.searchParams.get("orderId");

  if (!orderId) {
    return response({
      success: false,
      message: "Order ID required"
    }, 400);
  }

  return response({
    success: false,
    orderId,
    status: "NOT_FOUND",
    message: "Payment database is not configured yet"
  }, 404);
}

// Main Router
export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (request.method === "OPTIONS") {
      return new Response(null, {
        status: 204,
        headers: corsHeaders
      });
    }

    if (url.pathname === "/" ||
        url.pathname === "/api/health") {
      return health();
    }

    if (
      url.pathname === "/api/firebase-test" &&
      request.method === "GET"
    ) {
      return firebaseTest();
    }

    if (
      url.pathname === "/api/payment/request" &&
      request.method === "POST"
    ) {
      return receivePayment(request);
    }

    if (
      url.pathname === "/api/payment/verify" &&
      request.method === "POST"
    ) {
      return verifyPayment(request);
    }

    if (
      url.pathname === "/api/payment/status" &&
      request.method === "GET"
    ) {
      return paymentStatus(url);
    }

    return response({
      success: false,
      message: "Endpoint not found"
    }, 404);
  }
};
