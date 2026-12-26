import type { Metadata } from "next";
import YearEndReview from "@/components/YearEndReview";

export const metadata: Metadata = {
  title: "우리 가족의 한 해 | BingGround",
  description: "가족과 함께 만든 소중한 순간들을 돌아보는 연말 결산",
};

export default function YearEndPage() {
  return <YearEndReview />;
}
