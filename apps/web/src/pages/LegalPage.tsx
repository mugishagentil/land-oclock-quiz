import { Link } from "react-router";
import { GameCard, PlayShell } from "../components/ui";

/** Plain-language privacy notice and terms. Shown at /privacy and /terms (Google's consent screen links here). */
export function LegalPage({ kind }: { kind: "privacy" | "terms" }) {
  return (
    <PlayShell>
      <div className="mx-auto w-full max-w-2xl px-4 pb-16">
        <GameCard className="prose-sm space-y-4 leading-relaxed">
          {kind === "privacy" ? <Privacy /> : <Terms />}
          <p className="pt-2 text-sm font-medium text-muted">
            Last updated 2 December 2026 · <Link to={kind === "privacy" ? "/terms" : "/privacy"} className="font-bold text-purple underline underline-offset-4">{kind === "privacy" ? "Terms" : "Privacy"}</Link>
          </p>
        </GameCard>
      </div>
    </PlayShell>
  );
}

const H = ({ children }: { children: React.ReactNode }) => <h2 className="pt-2 text-lg font-extrabold">{children}</h2>;

function Privacy() {
  return (
    <>
      <h1 className="text-2xl font-extrabold">Privacy</h1>
      <p>Land O'clock Quiz lets people make quizzes and play them. This page explains what we store and why.</p>
      <H>Quiz creators (accounts)</H>
      <ul className="list-disc space-y-1 pl-5">
        <li>Your name and email address, and when you signed up and last signed in.</li>
        <li>Your password, stored only as a secure hash (we can't read it).</li>
        <li>If you use Google: your Google account ID, name, email and profile picture. We only ask Google for your basic profile and email.</li>
        <li>The quizzes you create, and the results of people who play them.</li>
      </ul>
      <H>Players (no account)</H>
      <p>The nickname you type, your answers, how fast you answered and your score. A cookie on your device remembers that you joined, so a refresh doesn't lose your place.</p>
      <H>How we use it</H>
      <p>Only to run the quizzes, show scoreboards and results to the quiz's creator, send account emails (confirming your email, resetting your password) and keep the service safe. We don't sell data or show ads.</p>
      <H>Where it's kept</H>
      <p>On our server, with regular backups. Quiz results are kept so creators can look back at them. Ask us if you want your account or data removed.</p>
      <H>Cookies</H>
      <p>Only the cookies needed to keep you signed in and to remember your place in a quiz. No tracking cookies.</p>
      <H>Contact</H>
      <p>Questions or requests: contact the Land O'clock team.</p>
    </>
  );
}

function Terms() {
  return (
    <>
      <h1 className="text-2xl font-extrabold">Terms of use</h1>
      <p>By creating an account or playing a quiz, you agree to these simple rules.</p>
      <H>Your account</H>
      <p>Keep your password private. You're responsible for what happens in your account. One person per account.</p>
      <H>Your quizzes</H>
      <p>You own the questions you write. Only publish content you have the right to use, and keep it respectful: no hateful, violent, sexual or illegal content, and no collecting other people's personal data through quizzes.</p>
      <H>Fair use</H>
      <p>Don't try to break, overload or cheat the service. We may close quizzes or suspend accounts that break these rules.</p>
      <H>The service</H>
      <p>We work hard to keep it running, but it's provided as it is, without guarantees. We may change these terms; the date below shows the latest version.</p>
    </>
  );
}
