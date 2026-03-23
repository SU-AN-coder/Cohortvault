import { NextRequest } from "next/server";

const API_PROXY_TARGET = process.env.COHORTVAULT_API_PROXY_TARGET?.replace(/\/$/, "");

function buildTargetUrl(path: string[], request: NextRequest) {
  if (!API_PROXY_TARGET) {
    throw new Error("COHORTVAULT_API_PROXY_TARGET is not configured.");
  }

  const url = new URL(`${API_PROXY_TARGET}/${path.join("/")}`);
  url.search = request.nextUrl.search;
  return url;
}

async function proxy(request: NextRequest, context: { params: Promise<{ path: string[] }> }) {
  const { path } = await context.params;
  const targetUrl = buildTargetUrl(path, request);

  const headers = new Headers(request.headers);
  headers.set("host", targetUrl.host);

  const response = await fetch(targetUrl, {
    method: request.method,
    headers,
    body: request.method === "GET" || request.method === "HEAD" ? undefined : request.body,
    redirect: "manual",
    cache: "no-store",
  });

  const responseHeaders = new Headers(response.headers);
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers: responseHeaders,
  });
}

export const dynamic = "force-dynamic";

export const GET = proxy;
export const POST = proxy;
export const PUT = proxy;
export const PATCH = proxy;
export const DELETE = proxy;
export const OPTIONS = proxy;
export const HEAD = proxy;
