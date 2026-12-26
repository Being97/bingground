import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { isValidYearEndSession, YEAR_END_COOKIE } from "@/lib/year-end-auth";
import { getFamilyYearReview } from "@/lib/notion-year-end";

export async function GET() {
  const cookieStore = await cookies();
  if (!isValidYearEndSession(cookieStore.get(YEAR_END_COOKIE)?.value)) {
    return NextResponse.json({ message: "로그인이 필요합니다." }, { status: 401 });
  }

  try {
    return NextResponse.json(await getFamilyYearReview());
  } catch (error) {
    console.error("Failed to load the year-end review", error);
    return NextResponse.json(
      { message: "연말 결산을 불러오지 못했어요. Notion 설정을 확인해 주세요." },
      { status: 502 },
    );
  }
}
