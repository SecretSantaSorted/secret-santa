import { ArrowRight, ArrowUpRight, Mail, Plus } from "lucide-react";
import { SampleLetter } from "../components/landing/sample-letter";
import { RepairExample } from "../components/landing/repair-example";
import { StepArt } from "../components/landing/step-art";
import s from "./home.module.css";

const createHref = "/exchange/?start=create";
const joinHref = "/exchange/?start=join";
const localDemo = process.env.NEXT_PUBLIC_LOCAL_DEMO === "true";

const steps = [
  {
    art: "invite",
    title: "Gather your people",
    text: "Pick a budget and a date. Gather 3 to 30 players, whether they’re across the desk or across the country.",
  },
  {
    art: "wishlist",
    title: "Leave a little hint",
    text: "Add a private wishlist. Rule out a match discreetly, or let the host keep pairs like partners from drawing each other.",
  },
  {
    art: "gift",
    title: "Open your envelope",
    text: "The draw checks every rule. Sign in to see just your recipient and their wishes, then pick a gift to make their day.",
  },
] as const;

const questions = [
  {
    q: "Can the host see who drew whom?",
    a: "No. The host can check the group’s progress, but there’s no master list of matches in the app. If the host plays too, they get their own private envelope like everyone else.",
  },
  {
    q: "Who can read my wishlist?",
    a: "You and your current Santa. They can read it when they open their envelope. If the draw changes, a former Santa loses access, but they may remember what they saw. Leave home addresses and sensitive details off your list.",
  },
  {
    q: "What if a match is off-limits?",
    a: "Tell the app privately who you can’t shop for. Hosts can also rule out a pair in both directions. If there’s no way to give everyone one valid match, the draw stops. It won’t quietly ignore a rule or publish a partial draw.",
  },
  {
    q: "Does private mean nobody could ever work it out?",
    a: "No. A small group or lots of restrictions can make a match easy to guess. The service processes assignments to run the draw and handle changes. This isn’t end-to-end encryption, and the app can’t stop someone from sharing their own result.",
  },
  {
    q: "Does it handle payments or delivery?",
    a: "No. The budget is a guide, not a payment. You buy and deliver the gift yourself. For teams in different cities, agree on a delivery plan before the draw.",
  },
];

function Wordmark() {
  return (
    <a href="#top" className={s.brand} aria-label="Secret Santa, Solved home">
      <span aria-hidden="true" />
      <span>Secret Santa, <i>Solved</i></span>
    </a>
  );
}

function StartLink() {
  return (
    <a className={s.primary} href={createHref}>
      Create an exchange <ArrowRight aria-hidden size={19} />
    </a>
  );
}

export default function Home() {
  return (
    <div className={s.home} id="top">
      <a href="#main" className={s.skip}>Skip to content</a>
      <header className={s.header}>
        <Wordmark />
        <nav aria-label="On this page">
          <a href="#how">How it works</a>
          <a href="#changes">Late changes</a>
          <a href="#privacy">Privacy &amp; FAQs</a>
        </nav>
        <a className={s.signIn} href="/exchange/">
          Sign in <ArrowUpRight aria-hidden size={17} />
        </a>
      </header>

      <main id="main">
        <section className={s.hero} aria-labelledby="greeting">
          <div className={s.intro}>
            <p className={s.suptitle}>
              <span className={s.star} aria-hidden="true" />
              For friends &amp; teams
            </p>
            <h1 id="greeting">
              Give a little.<br />
              <i>Keep a secret.</i>
            </h1>
            <p className={s.lede}>
              Run Secret Santa across cities with one budget, private wishlists
              and a draw that can adapt if someone drops out.
            </p>
            <div className={s.actions}>
              <StartLink />
              <a className={s.secondary} href={joinHref}>
                <Mail aria-hidden size={18} /> Join with a code
              </a>
            </div>
            {localDemo && (
              <p className={s.demo}>
                <a href="/exchange/?demo=1">Try the local demo <ArrowUpRight aria-hidden size={15} /></a>
                <span>Sample accounts. Use fictional details only.</span>
              </p>
            )}
          </div>
          <SampleLetter />
        </section>

        <section id="how" className={s.how} aria-labelledby="how-title">
          <div className={s.divider} aria-hidden="true"><span className={s.star} /></div>
          <p className={s.suptitle}>How it works</p>
          <h2 id="how-title">From invite to <i>unwrapping.</i></h2>
          <ol className={s.steps}>
            {steps.map(({ title, text, art }, index) => (
              <li key={art}>
                <StepArt kind={art} />
                <h3><span>0{index + 1}.</span> {title}</h3>
                <p>{text}</p>
              </li>
            ))}
          </ol>
        </section>

        <section id="changes" className={s.changes} aria-labelledby="changes-title">
          <div className={s.changeContent}>
            <div>
              <p className={s.suptitle}><span aria-hidden="true" className={s.star} /> Late changes</p>
              <h2 id="changes-title">One person leaves.<br /><i>What changes?</i></h2>
              <p className={s.changeIntro}>
                Instead of making everyone draw again, the app looks for the
                fewest changes that respect the rules and protect gifts already
                bought. If there’s no safe fix, it stops.
              </p>
            </div>
            <RepairExample />
          </div>
        </section>

        <section id="privacy" className={s.privacy} aria-labelledby="privacy-title">
          <div>
            <p className={s.suptitle}>Privacy &amp; FAQs</p>
            <h2 id="privacy-title">Who knows<br /><i>what?</i></h2>
          </div>
          <div className={s.faqs}>
            {questions.map(({ q, a }) => (
              <details key={q}>
                <summary>{q} <Plus size={21} aria-hidden /></summary>
                <p>{a}</p>
              </details>
            ))}
          </div>
        </section>

        <section className={s.last} aria-label="Get started">
          <span className={s.star} aria-hidden="true" />
          <h2>Let the <i>giving</i> begin.</h2>
          <StartLink />
        </section>
      </main>

      <footer className={s.footer}>
        <Wordmark />
        <nav aria-label="Get started">
          <a href={joinHref}>Join with a code</a>
          <a href="#privacy">Privacy &amp; FAQs</a>
          <a href="/exchange/">Sign in</a>
        </nav>
      </footer>
    </div>
  );
}
