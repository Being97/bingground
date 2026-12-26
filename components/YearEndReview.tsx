"use client";

import { FormEvent, useEffect, useState } from "react";
import Link from "next/link";
import type { FamilyYearReview } from "@/lib/notion-year-end";
import styles from "@/app/year-end/year-end.module.css";

type Screen = "checking" | "locked" | "loading" | "ready";

export default function YearEndReview() {
  const [screen, setScreen] = useState<Screen>("checking");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [review, setReview] = useState<FamilyYearReview | null>(null);

  async function loadReview() {
    setScreen("loading");
    const response = await fetch("/api/year-end/content", { cache: "no-store" });
    if (response.status === 401) {
      setScreen("locked");
      return;
    }
    if (!response.ok) {
      const data = (await response.json().catch(() => null)) as { message?: string } | null;
      setError(data?.message || "내용을 불러오지 못했어요.");
      setScreen("locked");
      return;
    }
    setReview((await response.json()) as FamilyYearReview);
    setScreen("ready");
  }

  useEffect(() => {
    let active = true;
    fetch("/api/year-end/content", { cache: "no-store" })
      .then(async (response) => {
        if (!active) return;
        if (response.status === 401) {
          setScreen("locked");
          return;
        }
        if (!response.ok) {
          const data = (await response.json().catch(() => null)) as { message?: string } | null;
          setError(data?.message || "내용을 불러오지 못했어요.");
          setScreen("locked");
          return;
        }
        setReview((await response.json()) as FamilyYearReview);
        setScreen("ready");
      })
      .catch(() => {
        if (!active) return;
        setError("내용을 불러오지 못했어요.");
        setScreen("locked");
      });
    return () => {
      active = false;
    };
  }, []);

  async function unlock(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setScreen("loading");
    const response = await fetch("/api/year-end/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ password }),
    });
    if (!response.ok) {
      const data = (await response.json().catch(() => null)) as { message?: string } | null;
      setError(data?.message || "입장할 수 없어요.");
      setScreen("locked");
      return;
    }
    await loadReview();
  }

  if (screen !== "ready" || !review) {
    return (
      <main className={styles.gate}>
        <div className={styles.snow} aria-hidden="true">✦　·　❄　·　✦　·　❄　·　✦</div>
        <section className={styles.gateCard}>
          <div className={styles.seal}>B</div>
          <p className={styles.gateEyebrow}>A PRIVATE FAMILY ALBUM</p>
          <h1><span>우리 가족의</span><span>한 해가 도착했어요</span></h1>
          {screen === "checking" ? (
            <div className={styles.loader} aria-label="입장 확인 중" />
          ) : (
            <form onSubmit={unlock} className={styles.passwordForm}>
              <label htmlFor="year-end-password">초대장 비밀번호</label>
              <div className={styles.passwordRow}>
                <input
                  id="year-end-password"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  type="password"
                  inputMode="numeric"
                  placeholder="•••••"
                  maxLength={20}
                  autoFocus
                  disabled={screen === "loading"}
                />
                <button type="submit" disabled={!password || screen === "loading"}>
                  {screen === "loading" ? "여는 중" : "열어보기"}
                </button>
              </div>
              <p className={styles.error} role="alert">{error}</p>
            </form>
          )}
        </section>
      </main>
    );
  }

  return (
    <main className={styles.page}>
      <header className={styles.topbar}>
        <Link href="/" className={styles.brand} aria-label="홈으로"><span>B</span></Link>
        <p>{review.familyName}의 연말 결산</p>
        <span className={styles.year}>{review.year}</span>
      </header>

      <section className={styles.hero}>
        {review.heroImage && <div className={styles.heroPhoto} style={{ backgroundImage: `url(${review.heroImage})` }} />}
        <div className={styles.heroGlow} />
        <div className={styles.heroContent}>
          <p className={styles.eyebrow}>OUR YEAR IN REVIEW · {review.year}</p>
          <div className={styles.star}><span>✦</span></div>
          <h1>{review.title}</h1>
          <p className={styles.intro}>{review.intro}</p>
          <div className={styles.scrollHint}><span>SCROLL TO REMEMBER</span><i /></div>
        </div>
      </section>

      {!review.configured && (
        <aside className={styles.previewNotice}>
          <i aria-hidden="true">✦</i>
          <span><b>미리보기 모드</b> · Notion을 연결하면 가족의 기록으로 바뀝니다.</span>
        </aside>
      )}

      {review.stats.length > 0 && (
        <section className={styles.section}>
          <div className={styles.sectionHeading}>
            <p>THE YEAR BY NUMBERS</p>
            <h2>숫자로 보는 우리의 {review.year}</h2>
          </div>
          <div className={styles.statsGrid}>
            {review.stats.map((stat, index) => (
              <article className={styles.statCard} key={stat.label}>
                <i>{String(index + 1).padStart(2, "0")}</i>
                <span className={styles.statEmoji}>{stat.emoji}</span>
                <p>{stat.label}</p>
                <strong>{stat.value}<small>{stat.unit}</small></strong>
              </article>
            ))}
          </div>
        </section>
      )}

      {review.memories.length > 0 && (
        <section className={`${styles.section} ${styles.memorySection}`}>
          <div className={styles.sectionHeading}>
            <p>TWELVE MONTHS, MANY MOMENTS</p>
            <h2>오래 기억하고 싶은 장면들</h2>
          </div>
          <div className={styles.timeline}>
            {review.memories.map((memory, index) => (
              <article className={`${styles.memory} ${memory.featured ? styles.featured : ""}`} key={memory.id}>
                <div className={styles.month}><span>{memory.month}</span></div>
                <div className={styles.memoryCard}>
                  <div className={styles.photo} style={memory.image ? { backgroundImage: `url(${memory.image})` } : undefined}>
                    {!memory.image && <span>{memory.emoji}</span>}
                    <i>{String(index + 1).padStart(2, "0")}</i>
                  </div>
                  <div className={styles.memoryCopy}>
                    <p className={styles.memoryMeta}>{memory.date || memory.month}{memory.person && ` · ${memory.person}`}</p>
                    <h3>{memory.title}</h3>
                    <p>{memory.description}</p>
                  </div>
                </div>
              </article>
            ))}
          </div>
        </section>
      )}

      {review.quotes.length > 0 && (
        <section className={`${styles.section} ${styles.quoteSection}`}>
          <div className={styles.sectionHeading}>
            <p>WORDS WE WANT TO KEEP</p>
            <h2>서로에게 남긴 한마디</h2>
          </div>
          <div className={styles.quotes}>
            {review.quotes.map((quote) => (
              <blockquote key={quote.id}>
                <span>“</span>
                <p>{quote.quote}</p>
                <footer>— {quote.person || review.familyName}</footer>
              </blockquote>
            ))}
          </div>
        </section>
      )}

      <footer className={styles.final}>
        <div className={styles.finalStars}>✦　✧　✦</div>
        <p>올해도 서로의 가장 따뜻한 편이 되어주어서</p>
        <h2>고맙고, 사랑해요.</h2>
        <span>{review.familyName} · {review.year}</span>
      </footer>
    </main>
  );
}
