import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  createClaimRequest,
  getMyClaimsRequest,
  withdrawClaimRequest,
} from '../api/claims';
import {
  getItemRequest,
} from '../api/items';
import { createReportRequest } from '../api/moderation';
import Button from '../components/common/Button';
import Icon from '../components/common/Icon';
import StatusBadge from '../components/items/StatusBadge';
import { useAuth } from '../hooks/useAuth';
import type { Claim } from '../types/claim';
import { getItemImages, type Item } from '../types/item';
import { REPORT_REASONS, REPORT_REASON_LABELS, type ReportReason } from '../types/moderation';
import { getErrorMessage } from '../utils/getErrorMessage';
import {
  canManageItem,
  getReporterEmail,
  getReporterId,
  getReporterName,
} from '../utils/itemOwner';

const formatDate = (value: string) =>
  new Intl.DateTimeFormat('en-IN', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(new Date(value));

const emptyClaimForm = {
  studentName: '',
  contactNumber: '',
  rollNumber: '',
  studyYear: '',
  message: '',
  verificationAnswer: '',
};

const ItemDetails = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();

  const [item, setItem] = useState<Item | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // The current user's own claims on this item (usually 0 or 1 relevant one).
  const [myClaims, setMyClaims] = useState<Claim[]>([]);
  const [activeImage, setActiveImage] = useState(0);
  const [claimForm, setClaimForm] = useState(emptyClaimForm);
  const [claimSubmitting, setClaimSubmitting] = useState(false);
  const [claimError, setClaimError] = useState('');

  const [reportOpen, setReportOpen] = useState(false);
  const [reportReason, setReportReason] = useState<ReportReason>('SPAM');
  const [reportDetails, setReportDetails] = useState('');
  const [reportSubmitting, setReportSubmitting] = useState(false);
  const [reportSubmitted, setReportSubmitted] = useState(false);
  const [reportError, setReportError] = useState('');

  const loadedItemId = useRef<string | null>(null);

  useEffect(() => {
    if (!id || loadedItemId.current === id) return;

    loadedItemId.current = id;
    getItemRequest(id)
      .then(setItem)
      .catch((err) => setError(getErrorMessage(err, 'Could not load report')))
      .finally(() => setLoading(false));
  }, [id]);

  const canManage = item ? canManageItem(item, user) : false;

  // Load the current user's claims for this item (to know if they already
  // have one pending/rejected) - only relevant when they might claim it.
  useEffect(() => {
    if (!item || !user || canManage) return;

    getMyClaimsRequest()
      .then((claims) =>
        setMyClaims(
          claims.filter((claim) => {
            const claimItemId =
              typeof claim.item === 'string' ? claim.item : claim.item?._id;
            return claimItemId === item._id;
          })
        )
      )
      .catch(() => {
        // Non-critical - the claim form will just show without prior context.
      });
  }, [item, user, canManage]);

  const handleClaimSubmit = async () => {
    if (!item) return;

    if (!user) {
      navigate('/login', { state: { from: { pathname: `/items/${item._id}` } } });
      return;
    }

    setClaimSubmitting(true);
    setClaimError('');
    try {
      const claim = await createClaimRequest({
        itemId: item._id,
        studentName: claimForm.studentName || user.name,
        contactNumber: claimForm.contactNumber,
        rollNumber: claimForm.rollNumber || undefined,
        studyYear: claimForm.studyYear || undefined,
        message: claimForm.message || undefined,
        verificationAnswer: claimForm.verificationAnswer || undefined,
      });
      setMyClaims((current) => [claim, ...current]);
      setClaimForm(emptyClaimForm);
    } catch (err) {
      setClaimError(getErrorMessage(err, 'Could not submit claim'));
    } finally {
      setClaimSubmitting(false);
    }
  };

  const handleWithdraw = async (claim: Claim) => {
    if (!window.confirm('Withdraw your claim?')) return;

    setClaimSubmitting(true);
    setClaimError('');
    try {
      await withdrawClaimRequest(claim._id);
      setMyClaims((current) =>
        current.map((c) =>
          c._id === claim._id ? { ...c, status: 'WITHDRAWN' } : c
        )
      );
    } catch (err) {
      setClaimError(getErrorMessage(err, 'Could not withdraw claim'));
    } finally {
      setClaimSubmitting(false);
    }
  };

  const handleReportSubmit = async () => {
    if (!item) return;

    setReportSubmitting(true);
    setReportError('');
    try {
      await createReportRequest(item._id, {
        reason: reportReason,
        details: reportDetails || undefined,
      });
      setReportSubmitted(true);
      setReportOpen(false);
    } catch (err) {
      setReportError(getErrorMessage(err, 'Could not submit report'));
    } finally {
      setReportSubmitting(false);
    }
  };

  if (loading) {
    return (
      <main className="app-page">
        <div className="mx-auto h-96 max-w-4xl animate-pulse rounded-xl bg-white" />
      </main>
    );
  }

  if (!item) {
    return (
      <main className="app-page">
        <div className="empty-state mx-auto max-w-3xl">
          <p className="app-error">{error || 'Report not found'}</p>
          <Link to="/browse" className="text-link mt-4">Back to browse <Icon name="arrow-right" size={15} /></Link>
        </div>
      </main>
    );
  }

  const isReporter = user ? getReporterId(item) === user.id : false;
  const myActiveClaim = myClaims.find((claim) => claim.status === 'PENDING');
  const myLatestClaim = myClaims[0];
  const images = getItemImages(item);
  const shownImage = images[Math.min(activeImage, images.length - 1)];
  return (
    <main className="app-page detail-page">
      <section className="page-frame detail-layout">
        <article className="case-file">
          <Link to="/browse" className="case-file-back"><Icon name="arrow-right" size={15} /> Back to reports</Link>
          <div className={`case-file-media ${shownImage ? '' : 'case-file-media--empty'}`}>
            {shownImage ? <img src={shownImage.url} alt={`${item.title}, photo ${activeImage + 1} of ${images.length}`} /> : <Icon name="box" size={70} />}
            <div className="case-file-badges"><StatusBadge type={item.type} /><StatusBadge status={item.status} /></div>
          </div>
          {images.length > 1 && (
            <div className="flex gap-2 px-1 pt-3" role="list" aria-label="Photos">
              {images.map((image, index) => (
                <button
                  key={image.publicId}
                  type="button"
                  role="listitem"
                  onClick={() => setActiveImage(index)}
                  aria-label={`Show photo ${index + 1}`}
                  aria-current={index === activeImage}
                  className={`h-16 w-16 overflow-hidden rounded-lg ring-2 transition ${index === activeImage ? 'ring-slate-900' : 'ring-transparent opacity-70 hover:opacity-100'}`}
                >
                  <img src={image.url} alt="" className="h-full w-full object-cover" loading="lazy" />
                </button>
              ))}
            </div>
          )}
          <div className="case-file-content">
            <p className="case-file-label">{item.category} · {item.type === 'LOST' ? 'Looking for this' : 'Ready to return'}</p>
            <h1>{item.title}</h1>
            <dl className="case-meta">
              <div><span><Icon name="tag" size={15} /></span><dt>Category</dt><dd>{item.category}</dd></div>
              <div><span><Icon name="location" size={15} /></span><dt>Location</dt><dd className="case-meta__place">{item.location}</dd></div>
              <div><span><Icon name="calendar" size={15} /></span><dt>{item.type === 'LOST' ? 'Lost on' : 'Found on'}</dt><dd>{formatDate(item.itemDate)}</dd></div>
            </dl>
            <div className="case-description"><h2>Case notes</h2><p>{item.description}</p></div>

            {item.status === 'CLAIMED' && (
              <div className="case-note case-note--claimed"><span><Icon name="clipboard" size={17} /></span><div><h2>Claim in progress</h2><p>{item.claimedBy ? <>{item.claimedBy.studentName}{item.claimedBy.rollNumber ? ` (${item.claimedBy.rollNumber})` : ''} · {item.claimedBy.contactNumber}{item.claimedBy.studyYear ? ` · ${item.claimedBy.studyYear}` : ''}</> : 'A claim on this item has been accepted.'}</p></div></div>
            )}
            {item.status === 'RETURNED' && (
              <div className="case-note case-note--returned"><span><Icon name="check" size={17} /></span><div><h2>Returned successfully</h2><p>{item.returnedTo ? <>{item.returnedTo.name}{item.returnedTo.phone ? ` · ${item.returnedTo.phone}` : ''}</> : 'This item is back with its owner.'}</p></div></div>
            )}
            {item.custody === 'AT_DESK' && item.status !== 'RETURNED' && (
              <div className="case-note case-note--claimed"><span><Icon name="shield" size={17} /></span><div><h2>Held at the guard desk</h2><p>Campus security has this item. Once your claim is accepted, collect it there with your pickup code and college ID.</p></div></div>
            )}
            {error && <p className="app-error">{error}</p>}
          </div>
        </article>

        <aside className="case-sidebar">
          <div className="case-action-card case-contact-card">
            <span className="case-action-icon"><Icon name="user" size={18} /></span>
            <p className="case-action-kicker">Posted by</p>
            <h2>{getReporterName(item)}</h2>
            <p>Reach out directly if this looks like a possible match.</p>
            {getReporterEmail(item) && <a className="case-contact-email" href={`mailto:${getReporterEmail(item)}`}><Icon name="mail" size={14} /> {getReporterEmail(item)}</a>}
            <div className="case-contact-info"><Icon name="mail" size={15} /><span>{item.contactInfo}</span></div>
          </div>

          {/* Report inappropriate/fake post - any signed-in non-owner viewer */}
          {user && !isReporter && (
            <div className="case-action-card case-moderation-card">
              {reportSubmitted ? (
                <p className="case-success"><Icon name="check" size={16} /> Thanks — our moderators will take a look.</p>
              ) : reportOpen ? (
                <div className="case-inline-form">
                  <h2>Report this post</h2>
                  <select
                    value={reportReason}
                    onChange={(event) =>
                      setReportReason(event.target.value as ReportReason)
                    }
                  >
                    {REPORT_REASONS.map((reason) => (
                      <option key={reason} value={reason}>
                        {REPORT_REASON_LABELS[reason]}
                      </option>
                    ))}
                  </select>
                  <textarea
                    value={reportDetails}
                    onChange={(event) => setReportDetails(event.target.value)}
                    placeholder="Anything else moderators should know? (optional)"
                    rows={3}
                  />
                  {reportError && (
                    <p className="app-error">{reportError}</p>
                  )}
                  <div className="case-inline-actions">
                    <Button
                      type="button"
                      variant="secondary"
                      onClick={() => setReportOpen(false)}
                      className="w-full"
                    >
                      Cancel
                    </Button>
                    <Button
                      type="button"
                      variant="secondary"
                      loading={reportSubmitting}
                      onClick={() => void handleReportSubmit()}
                      className="w-full button-danger"
                    >
                      Submit report
                    </Button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setReportOpen(true)}
                  className="case-report-trigger"
                >
                  <Icon name="x-circle" size={15} /> Report inappropriate or fake post
                </button>
              )}
            </div>
          )}

          {/* Claim this item - visible to non-owners while the report is open */}
          {item.status === 'OPEN' && !canManage && !isReporter && (
            <div className="case-action-card case-claim-card">
              <span className="case-action-icon"><Icon name="key" size={18} /></span>
              <p className="case-action-kicker">Think this is yours?</p>
              <h2>Claim this item</h2>

              {myActiveClaim ? (
                <div className="case-inline-form">
                  <p className="case-note-inline case-note-inline--amber">Your claim is pending review by the reporter.</p>
                  <Button
                    type="button"
                    variant="secondary"
                    loading={claimSubmitting}
                    onClick={() => void handleWithdraw(myActiveClaim)}
                    className="w-full"
                  >
                    Withdraw claim
                  </Button>
                </div>
              ) : (
                <div className="case-inline-form">
                  {myLatestClaim?.status === 'REJECTED' && (
                    <p className="case-note-inline case-note-inline--coral">
                      Your previous claim wasn't accepted
                      {myLatestClaim.decisionNote
                        ? `: ${myLatestClaim.decisionNote}`
                        : '.'}{' '}
                      You can submit a new one below.
                    </p>
                  )}
                  <input
                    value={claimForm.studentName}
                    onChange={(event) =>
                      setClaimForm((current) => ({
                        ...current,
                        studentName: event.target.value,
                      }))
                    }
                    placeholder={user?.name || 'Your name'}
                    aria-label="Your name"
                  />
                  <input
                    value={claimForm.contactNumber}
                    onChange={(event) =>
                      setClaimForm((current) => ({
                        ...current,
                        contactNumber: event.target.value,
                      }))
                    }
                    placeholder="Contact number"
                    aria-label="Contact number"
                  />
                  <input
                    value={claimForm.rollNumber}
                    onChange={(event) =>
                      setClaimForm((current) => ({
                        ...current,
                        rollNumber: event.target.value,
                      }))
                    }
                    placeholder="Roll number"
                    aria-label="Roll number"
                  />
                  <input
                    value={claimForm.studyYear}
                    onChange={(event) =>
                      setClaimForm((current) => ({
                        ...current,
                        studyYear: event.target.value,
                      }))
                    }
                    placeholder="Study year"
                    aria-label="Study year"
                  />
                  {item.verificationQuestion && (
                    <label className="flex flex-col gap-1 text-left text-sm">
                      <span className="font-semibold">The finder asks: {item.verificationQuestion}</span>
                      <input
                        value={claimForm.verificationAnswer}
                        onChange={(event) =>
                          setClaimForm((current) => ({
                            ...current,
                            verificationAnswer: event.target.value,
                          }))
                        }
                        placeholder="Your answer (only the finder sees it)"
                        maxLength={300}
                        required
                      />
                    </label>
                  )}
                  <textarea
                    value={claimForm.message}
                    onChange={(event) =>
                      setClaimForm((current) => ({
                        ...current,
                        message: event.target.value,
                      }))
                    }
                    placeholder="How can you describe/identify this item? (optional but helps the reporter verify you)"
                    rows={3}
                    aria-label="Message for reporter"
                  />
                  {claimError && (
                    <p className="app-error">{claimError}</p>
                  )}
                  <Button
                    type="button"
                    loading={claimSubmitting}
                    onClick={() => void handleClaimSubmit()}
                    className="w-full"
                  >
                    Submit claim
                  </Button>
                </div>
              )}
            </div>
          )}

          {canManage && (
            <div className="case-action-card case-manage-card">
              <span className="case-action-icon"><Icon name="settings" size={18} /></span>
              <p className="case-action-kicker">Your report</p>
              <h2>Manage this case</h2>
              <p>Review claims, contact classmates, and update this report in one place.</p>
              <Link to={`/items/${item._id}/manage`} className="case-card-button">
                <Button icon={<Icon name="arrow-right" size={16} />} iconPosition="end">Manage report</Button>
              </Link>
            </div>
          )}
        </aside>
      </section>
    </main>
  );
};

export default ItemDetails;
