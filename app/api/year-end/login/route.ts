import { NextResponse } from "next/server";
import { createYearEndSession, YEAR_END_COOKIE, yearEndSessionMaxAge } from "@/lib/year-end-auth";

export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as { password?: string } | null;
  const password = process.env.YEAR_END_PASSWORD || "67813";

  if (body?.password !== password) {
    return NextResponse.json({ message: "비밀번호가 맞지 않아요." }, { status: 401 });
  }

  const response = NextResponse.json({ ok: true });
  response.cookies.set(YEAR_END_COOKIE, createYearEndSession(), {
    httpOnly: true,
    sameSite: "strict",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: yearEndSessionMaxAge,
  });
  return response;
}
