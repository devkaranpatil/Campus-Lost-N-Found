import type { UserRole } from '../../types/user';
import { Setting } from './Setting';

const STEPS: Record<UserRole, string[]> = {
  STUDENT: [
    'Ask about the item you lost. Describe it as fully as you can.',
    'If something similar is at the desk, answer the questions. If not, we keep looking for 60 days.',
    'The college checks your answers and may ask more in the same chat.',
    'Once approved, take your pickup code and college ID to the guard desk.',
  ],
  GUARD: [
    'Log every item that is handed in, with a photo and any mark only the owner would know.',
    'Write the tag on a label, attach it, and give the finder the receipt code.',
    'To hand over, enter the tag and the code the student shows you, then check their college ID.',
    'Made a mistake? Open Items held and ask for a correction.',
  ],
  ADMIN: [
    'Open a case from the review queue and compare the answers with the marks the desk recorded.',
    'Ask for more in the chat if you are unsure. Never reveal what the desk recorded.',
    'Approve, reject or send it to the principal, always with a reason.',
    'Run a stock count now and then to find missing items.',
  ],
  PRINCIPAL: [
    'Cases lists what needs you: high-value items, disputes, escalations and appeals.',
    'Red flags shows unusual patterns. Trace an item shows one item from start to finish.',
    'Open Log and press Check the log regularly, and keep an exported copy outside this system.',
    'Give guards and admins their roles under People.',
  ],
};
const QUESTIONS: Record<'STUDENT' | 'STAFF', [string, string][]> = {
  STUDENT: [
    ["Why can't I see the found items?", 'If everyone could see them, anyone could claim them. You describe yours first.'],
    ['My request was rejected. What now?', 'Open it to read the reason. You can appeal to the principal once.'],
    ['My pickup code is locked.', 'It locks after five wrong tries. Speak to the college; an admin can issue a new one.'],
    ['I found something.', 'Take it to the guard desk, ask for a receipt and give your account email. It then appears under My receipts.'],
  ],
  STAFF: [
    ['Can I undo a decision?', 'Not by yourself. The principal can revoke an approval before the item is collected.'],
    ['Why was I refused an approval?', "You can't approve an item you logged yourself. Another admin has to decide."],
  ],
};

const HelpSettings = ({ role }: { role: UserRole }) => (
  <>
    <Setting title="How it works for you"><ol className="list-decimal space-y-2 pl-5 text-slate-700">{STEPS[role].map((step) => <li key={step}>{step}</li>)}</ol></Setting>
    <Setting title="Common questions">
      {QUESTIONS[role === 'STUDENT' ? 'STUDENT' : 'STAFF'].map(([question, answer]) => (
        <details key={question} className="border-b border-slate-200 py-3">
          <summary className="cursor-pointer font-semibold">{question}</summary>
          <p className="mb-0 mt-2 text-slate-600">{answer}</p>
        </details>
      ))}
    </Setting>
  </>
);

export default HelpSettings;
