import Link from "next/link";
import { getCurrentUser } from "@/lib/auth";
import "./landing.css";

export const dynamic = "force-dynamic";

const MODALITIES = [
  { icon: "🖼", title: "Images", body: "Product shots, posters, concept art. Edit with references, inpainting and style transfer." },
  { icon: "🎬", title: "Video", body: "Text-to-video and image-to-video clips with cinematic camera moves, right in the thread." },
  { icon: "🎧", title: "Audio", body: "Music loops, voice-over and sound effects with an inline player for every track." },
  { icon: "🧊", title: "3D", body: "Turn an image or idea into a 3D model you can orbit and inspect without leaving chat." },
];

const STEPS = [
  { n: "01", title: "Describe the goal", body: "Write what you want in plain language. Attach images, video or audio as references." },
  { n: "02", title: "The agent plans & asks", body: "It breaks the work into steps, asks about style or ratio, and checks with you before expensive runs." },
  { n: "03", title: "Watch it render", body: "Live progress cards turn into finished media. Download it, or reuse it in the next step." },
];

const FEATURES = [
  { title: "Live progress", body: "See every generation running in real time, with status and logs." },
  { title: "You stay in control", body: "Questions and approvals appear as simple forms right in the chat." },
  { title: "Pick your models", body: "Let the agent choose, or pin your favourite model for each task." },
  { title: "One-click skills", body: "Save prompts as reusable recipes and run them with a single click." },
  { title: "Full history", body: "Every conversation and asset is saved and can be reopened at any time." },
  { title: "Private by design", body: "Your API key stays on the server. Your work stays in your account." },
];

export default async function Landing() {
  const user = await getCurrentUser();
  const primaryHref = user ? "/studio" : "/login?mode=signup";
  const primaryLabel = user ? "Open the studio" : "Start creating — free";

  return (
    <div className="lp">
      <div className="lp-bg" aria-hidden>
        <span className="blob b1" />
        <span className="blob b2" />
        <span className="blob b3" />
        <span className="grid" />
      </div>

      <header className="lp-nav">
        <Link href="/" className="lp-brand">
          <span className="lp-mark" aria-hidden />
          Creative Studio
        </Link>
        <nav className="lp-links">
          <a href="#create">Create</a>
          <a href="#how">How it works</a>
          <a href="#features">Features</a>
        </nav>
        <div className="lp-nav-cta">
          {user ? (
            <Link href="/studio" className="lp-btn solid sm">Open studio</Link>
          ) : (
            <>
              <Link href="/login" className="lp-btn ghost sm">Sign in</Link>
              <Link href="/login?mode=signup" className="lp-btn solid sm">Get started</Link>
            </>
          )}
        </div>
      </header>

      <main>
        {/* ---------- hero ---------- */}
        <section className="lp-hero">
          <div className="lp-hero-copy">
            <span className="lp-pill"><span className="dot" /> AI creative studio · powered by fal</span>
            <h1>
              Describe it.
              <br />
              <span className="grad">The agent creates it.</span>
            </h1>
            <p className="lp-lead">
              Images, video, music and 3D from a single conversation. The agent plans the work, asks when it needs to,
              and shows the finished media right in your chat.
            </p>
            <div className="lp-cta-row">
              <Link href={primaryHref} className="lp-btn solid lg">{primaryLabel} →</Link>
              <a href="#how" className="lp-btn ghost lg">See how it works</a>
            </div>
            <div className="lp-trust">
              <span>🖼 Image</span><span>🎬 Video</span><span>🎧 Audio</span><span>🧊 3D</span>
            </div>
          </div>

          <div className="lp-hero-art" aria-hidden>
            <div className="orb o1" />
            <div className="orb o2" />
            <div className="ring" />
            <div className="cube">
              <span className="f front" /><span className="f back" /><span className="f right" />
              <span className="f left" /><span className="f top" /><span className="f bottom" />
            </div>

            <div className="lp-chat glass">
              <div className="lp-chat-row user">A neon ramen shop in the rain, then animate it</div>
              <div className="lp-chat-row agent">
                <span className="av">◆</span>
                <div>
                  <div className="muted">Planning 2 steps · asking 1 question</div>
                  <div className="lp-q">
                    Aspect ratio?
                    <span className="opt on">16:9</span><span className="opt">9:16</span><span className="opt">1:1</span>
                  </div>
                </div>
              </div>
              <div className="lp-op">
                <div className="lp-op-head"><span className="spin" /> Generating video <span className="tag">running</span></div>
                <div className="lp-bar"><span /></div>
              </div>
              <div className="lp-thumb">
                <span className="play">▶</span>
              </div>
            </div>
          </div>
        </section>

        {/* ---------- modalities ---------- */}
        <section id="create" className="lp-section">
          <div className="lp-head">
            <span className="lp-eyebrow">One agent, every medium</span>
            <h2>Everything you need to create, in one chat</h2>
          </div>
          <div className="lp-cards four">
            {MODALITIES.map((m, i) => (
              <article key={m.title} className={`lp-card glass tilt c${i}`}>
                <div className="lp-icon">{m.icon}</div>
                <h3>{m.title}</h3>
                <p>{m.body}</p>
              </article>
            ))}
          </div>
        </section>

        {/* ---------- how it works ---------- */}
        <section id="how" className="lp-section">
          <div className="lp-head">
            <span className="lp-eyebrow">How it works</span>
            <h2>From an idea to finished media in three steps</h2>
          </div>
          <ol className="lp-steps">
            {STEPS.map((s) => (
              <li key={s.n} className="glass">
                <span className="lp-num">{s.n}</span>
                <h3>{s.title}</h3>
                <p>{s.body}</p>
              </li>
            ))}
          </ol>
        </section>

        {/* ---------- features ---------- */}
        <section id="features" className="lp-section">
          <div className="lp-split">
            <div className="lp-head left">
              <span className="lp-eyebrow">Built for real work</span>
              <h2>An agent that works with you</h2>
              <p className="lp-lead">
                Not a one-shot prompt box. Your creative partner plans, asks before spending, and keeps everything
                organised so you can come back to it.
              </p>
              <Link href={primaryHref} className="lp-btn solid">{primaryLabel} →</Link>
            </div>
            <div className="lp-features">
              {FEATURES.map((f) => (
                <div key={f.title} className="lp-feature glass">
                  <span className="check">✦</span>
                  <div>
                    <h4>{f.title}</h4>
                    <p>{f.body}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* ---------- final CTA ---------- */}
        <section className="lp-section">
          <div className="lp-final">
            <div className="orb o3" aria-hidden />
            <h2>Ready to make something amazing?</h2>
            <p className="lp-lead">Create a free account and send your first prompt in under a minute.</p>
            <Link href={primaryHref} className="lp-btn light lg">{primaryLabel} →</Link>
          </div>
        </section>
      </main>

      <footer className="lp-footer">
        <span className="lp-brand small"><span className="lp-mark" aria-hidden /> Creative Studio</span>
        <span className="muted">Generations run on fal.ai and may incur costs.</span>
        <span className="muted">© {new Date().getFullYear()}</span>
      </footer>
    </div>
  );
}
