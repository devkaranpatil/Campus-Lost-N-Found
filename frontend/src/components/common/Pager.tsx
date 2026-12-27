import Button from './Button';

const Pager = ({ page, pages, onChange }: { page: number; pages: number; onChange: (page: number) => void }) =>
  pages <= 1 ? null : (
    <nav className="mt-5 flex items-center justify-center gap-3 text-sm" aria-label="Pages">
      <Button type="button" variant="secondary" disabled={page <= 1} onClick={() => onChange(page - 1)}>Previous</Button>
      <span className="text-slate-600">Page {page} of {pages}</span>
      <Button type="button" variant="secondary" disabled={page >= pages} onClick={() => onChange(page + 1)}>Next</Button>
    </nav>
  );

export default Pager;
