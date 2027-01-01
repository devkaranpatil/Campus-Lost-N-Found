import PageHeader from '../components/common/PageHeader';
import Panel from '../components/common/Panel';

const CONTACT = 'karan.patil.prof@gmail.com';
const Mail = () => <a href={`mailto:${CONTACT}`} className="font-semibold underline">{CONTACT}</a>;

const SECTIONS: { title: string; points: string[] }[] = [
  {
    title: 'What is stored',
    points: [
      'Your account: your name, your email address and a scrambled form of your password that nobody can read.',
      'If you sign in with Google, Facebook or Apple: the name, email address and, if they send one, the link to your profile picture. Refound uses these only to sign you in and set up your account. It never sees your password there and never posts for you.',
      'Your requests: what you lost, where and when, your answers to the questions, your roll number and your contact number.',
      'Items handed in: photos and a description of the item, and the finder’s name and contact if they choose to give them.',
      'A permanent log of what was done and by whom, so a decision can be checked later.',
      'On your device: your sign-in, and your choices for theme, text size and motion. Refound has no adverts and no tracking or analytics tools of its own.',
    ],
  },
  {
    title: 'Who can see it',
    points: [
      'Admins and the principal can read your requests, answers, roll number and contact number.',
      'The guard sees your name and roll number when you come to collect an item.',
      'The guard writes down who handed an item in. Only admins, the principal and the finder can look that up later.',
      'Other students never see your requests.',
      'Karan Patil, who runs the site, can reach everything stored, to keep it working.',
      'Your data is never sold or used for advertising.',
    ],
  },
  {
    title: 'Services Refound uses',
    points: [
      'Supabase keeps the accounts, records and photos, in its Mumbai region. Items are matched to requests there too.',
      'Vercel delivers the website.',
      'Gmail sends the emails with your codes and links.',
      'Google Fonts supplies the lettering, so Google receives your IP address when a page loads. When you sign up, Google’s public DNS service is asked whether the part of your email after the @ can receive mail. It is not sent the rest of your address.',
      'Google, Facebook or Apple, only if you choose to sign in with them.',
      'Upstash counts how often an account sends requests, to stop misuse. It receives an account number, not your name or email.',
    ],
  },
  {
    title: 'How long it is kept',
    points: [
      'Records are kept until they are deleted. Nothing is removed automatically.',
      'Students can delete their account under Settings, Privacy, once they have no open request. That removes the profile, alerts and saved contact details.',
      'The college’s record of requests, decisions and handovers stays, with the name, roll number and contact number given in them.',
      'The sign-in record, which holds your email address, also stays after you delete your account. Email the address below to have it removed.',
    ],
  },
];

/** Public: what Refound stores, and who can see it. Google and Facebook link here. Keep it true when the data changes. */
const Privacy = () => (
  <main className="app-page">
    <section className="page-frame max-w-3xl">
      <PageHeader title="Privacy" subtitle="What Refound stores about you, who can see it, and how to have it removed. Last updated 1 January 2027." />
      <div className="space-y-5">
        <Panel>
          <p>Refound is a student project for lost and found at PICT. It is run by Karan Patil and is not an official college service.</p>
        </Panel>
        {SECTIONS.map(({ title, points }) => (
          <Panel key={title} title={title}>
            <ul className="list-disc space-y-2 pl-5 text-slate-700">{points.map((point) => <li key={point}>{point}</li>)}</ul>
          </Panel>
        ))}
        <Panel title="Your choices">
          <p>You can download a copy of your data under Settings, Privacy. To ask a question, correct something or have your data deleted, email <Mail />. If this page changes, the date at the top changes too.</p>
        </Panel>
      </div>
    </section>
  </main>
);

export default Privacy;
