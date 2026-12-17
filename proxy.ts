import { type NextRequest, NextResponse } from "next/server";
import { updateSession } from "@/utils/supabase/middleware";

// Protected routes that require authentication
const PROTECTED_ROUTES = ["/", "/clients", "/services", "/invoices", "/settings"];
// Auth routes that should redirect to dashboard if already logged in
const AUTH_ROUTES = ["/login", "/register"];

function redirectWithCookies(url: URL, sourceResponse: NextResponse) {
  const response = NextResponse.redirect(url);
  sourceResponse.cookies.getAll().forEach((cookie) => {
    response.cookies.set(cookie);
  });
  return response;
}

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // Run Supabase session refresh once and reuse the resolved user
  const { supabaseResponse, user } = await updateSession(request);

  const isProtectedRoute = PROTECTED_ROUTES.some(
    (route) => pathname === route || pathname.startsWith(route + "/")
  );
  const isAuthRoute = AUTH_ROUTES.includes(pathname);

  if (!user && isProtectedRoute) {
    const loginUrl = request.nextUrl.clone();
    loginUrl.pathname = "/login";
    return redirectWithCookies(loginUrl, supabaseResponse);
  }

  if (user && isAuthRoute) {
    const dashboardUrl = request.nextUrl.clone();
    dashboardUrl.pathname = "/";
    return redirectWithCookies(dashboardUrl, supabaseResponse);
  }

  return supabaseResponse;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
