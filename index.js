
export default {
  async fetch(request, env) {
    const cors = {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
      "Content-Type": "application/json"
    };

    if (request.method === "OPTIONS") {
      return new Response(null, { headers: cors });
    }

    const url = new URL(request.url);

    if (url.pathname === "/") {
      return Response.json({
        success: true,
        message: "Digital Bonik API is Running",
        mode: "TEST"
      }, { headers: cors });
    }

    if (url.pathname === "/api/payment/request" && request.method === "POST") {
      let data;

      try {
        data = await request.json();
      } catch {
        return Response.json({
          success: false,
          message: "Invalid JSON"
        }, { status: 400, headers: cors });
      }

      return Response.json({
        success: true,
        status: "SUCCESS",
        message: "Test payment request successful",
        received: data,
        transactionId: "DB-TEST-" + Date.now()
      }, { headers: cors });
    }

    return Response.json({
      success: false,
      message: "API endpoint not found"
    }, { status: 404, headers: cors });
  }
};
