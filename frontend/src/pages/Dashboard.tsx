import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { getMyClaimsRequest, withdrawClaimRequest } from "../api/claims";
import { deleteItemRequest, getMyItemsRequest } from "../api/items";
import Button from "../components/common/Button";
import EmptyState from "../components/common/EmptyState";
import ItemCard from "../components/items/ItemCard";
import StatusBadge from "../components/items/StatusBadge";
import { useAuth } from "../hooks/useAuth";
import type { Claim, ClaimStatus } from "../types/claim";
import type { Item, ItemStatus } from "../types/item";
import { getErrorMessage } from "../utils/getErrorMessage";

const STATUS_TABS: { label: string; value: ItemStatus | "ALL" }[] = [
  { label: "All", value: "ALL" },
  { label: "Open", value: "OPEN" },
  { label: "Claimed", value: "CLAIMED" },
  { label: "Returned", value: "RETURNED" },
];

const claimBadgeStatus = (status: ClaimStatus): ItemStatus =>
  status === "PENDING"
    ? "OPEN"
    : status === "ACCEPTED"
      ? "CLAIMED"
      : "RETURNED";

const formatDate = (value: string) =>
  new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(new Date(value));

const Dashboard = () => {
  const { user } = useAuth();
  const [items, setItems] = useState<Item[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [statusFilter, setStatusFilter] = useState<ItemStatus | "ALL">("ALL");
  const loadedInitialItems = useRef(false);

  const [myClaims, setMyClaims] = useState<Claim[]>([]);
  const [claimsLoading, setClaimsLoading] = useState(true);
  const [claimsError, setClaimsError] = useState("");
  const [withdrawingId, setWithdrawingId] = useState("");

  const loadItems = async () => {
    setError("");
    setLoading(true);
    try {
      setItems(await getMyItemsRequest());
    } catch (err) {
      setError(getErrorMessage(err, "Could not load your reports"));
    } finally {
      setLoading(false);
    }
  };

  const loadMyClaims = async () => {
    setClaimsError("");
    setClaimsLoading(true);
    try {
      setMyClaims(await getMyClaimsRequest());
    } catch (err) {
      setClaimsError(getErrorMessage(err, "Could not load your claims"));
    } finally {
      setClaimsLoading(false);
    }
  };

  useEffect(() => {
    if (loadedInitialItems.current) return;

    loadedInitialItems.current = true;
    void loadItems();
    void loadMyClaims();
  }, []);

  const handleDelete = async (item: Item) => {
    if (!window.confirm(`Delete "${item.title}"?`)) return;

    try {
      await deleteItemRequest(item._id);
      setItems((current) =>
        current.filter((currentItem) => currentItem._id !== item._id),
      );
    } catch (err) {
      setError(getErrorMessage(err, "Could not delete report"));
    }
  };

  const handleWithdraw = async (claim: Claim) => {
    if (!window.confirm("Withdraw this claim?")) return;

    setWithdrawingId(claim._id);
    try {
      await withdrawClaimRequest(claim._id);
      setMyClaims((current) =>
        current.map((c) =>
          c._id === claim._id ? { ...c, status: "WITHDRAWN" } : c,
        ),
      );
    } catch (err) {
      setClaimsError(getErrorMessage(err, "Could not withdraw claim"));
    } finally {
      setWithdrawingId("");
    }
  };

  const visibleItems =
    statusFilter === "ALL"
      ? items
      : items.filter((item) => item.status === statusFilter);

  const statusCounts = items.reduce<Record<string, number>>((counts, item) => {
    counts[item.status] = (counts[item.status] || 0) + 1;
    return counts;
  }, {});

  const activeClaims = myClaims.filter((claim) =>
    ["PENDING", "ACCEPTED"].includes(claim.status),
  );
  const pastClaims = myClaims.filter((claim) =>
    ["REJECTED", "WITHDRAWN"].includes(claim.status),
  );

  return (
    <main className="min-h-[calc(100vh-73px)] bg-slate-50">
      <section className="mx-auto max-w-6xl px-6 py-10">
        <div className="flex flex-col justify-between gap-5 sm:flex-row sm:items-end">
          <div>
            <p className="text-sm font-semibold uppercase tracking-wide text-slate-500">
              Dashboard
            </p>
            <h1 className="mt-2 text-3xl font-semibold text-slate-950">
              Your reports
            </h1>
            <p className="mt-2 text-sm text-slate-600">
              Signed in as {user?.name} ({user?.role})
            </p>
          </div>

          <div className="flex gap-3">
            <Link to="/report/lost">
              <Button variant="secondary">Report Lost</Button>
            </Link>
            <Link to="/report/found">
              <Button>Report Found</Button>
            </Link>
          </div>
        </div>

        {error && <p className="mt-6 text-sm text-red-600">{error}</p>}

        <div className="mt-8 flex flex-wrap gap-2">
          {STATUS_TABS.map((tab) => {
            const count =
              tab.value === "ALL" ? items.length : statusCounts[tab.value] || 0;
            const active = statusFilter === tab.value;
            return (
              <button
                key={tab.value}
                type="button"
                onClick={() => setStatusFilter(tab.value)}
                className={`rounded-full px-4 py-1.5 text-sm font-medium ring-1 ring-inset transition ${
                  active
                    ? "bg-slate-900 text-white ring-slate-900"
                    : "bg-white text-slate-600 ring-slate-300 hover:bg-slate-50"
                }`}
              >
                {tab.label} ({count})
              </button>
            );
          })}
        </div>

        <div className="mt-6">
          {loading ? (
            <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
              {Array.from({ length: 3 }).map((_, index) => (
                <div
                  key={index}
                  className="h-72 animate-pulse rounded-lg border border-slate-200 bg-white"
                />
              ))}
            </div>
          ) : visibleItems.length > 0 ? (
            <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
              {visibleItems.map((item) => (
                <div key={item._id} className="space-y-3">
                  <ItemCard item={item} />
                  <div className="flex gap-3">
                    <Link to={`/items/${item._id}/edit`} className="flex-1">
                      <Button variant="secondary" className="w-full">
                        Edit
                      </Button>
                    </Link>
                    <Button
                      type="button"
                      variant="secondary"
                      onClick={() => void handleDelete(item)}
                      className="flex-1 border-red-200 text-red-700 hover:bg-red-50"
                    >
                      Delete
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          ) : items.length === 0 ? (
            <EmptyState
              title="No reports yet"
              message="Create your first lost or found report so classmates can help recover the item."
              action={
                <Link to="/report/lost">
                  <Button>Create lost report</Button>
                </Link>
              }
            />
          ) : (
            <EmptyState
              title="Nothing here"
              message="No reports match this status yet."
            />
          )}
        </div>

        <div className="mt-14">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="text-xl font-semibold text-slate-950">
                Claims you've submitted
              </h2>
              <p className="mt-1 text-sm text-slate-600">
                Track items you've asked to claim, and withdraw a request while
                it's still pending.
              </p>
            </div>
            <Link to="/claims">
              <Button variant="secondary">View claim details</Button>
            </Link>
          </div>

          {claimsError && (
            <p className="mt-4 text-sm text-red-600">{claimsError}</p>
          )}

          {claimsLoading ? (
            <div className="mt-5 h-24 animate-pulse rounded-lg border border-slate-200 bg-white" />
          ) : myClaims.length === 0 ? (
            <div className="mt-5">
              <EmptyState
                title="No claims yet"
                message="When you claim a found item (or someone claims your lost item), it'll show up here."
              />
            </div>
          ) : (
            <div className="mt-5 space-y-3">
              {[...activeClaims, ...pastClaims].map((claim) => {
                const claimItem =
                  typeof claim.item === "string" ? null : claim.item;
                return (
                  <div
                    key={claim._id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white p-4 shadow-sm"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <StatusBadge status={claimBadgeStatus(claim.status)} />
                        <span className="text-xs font-medium uppercase tracking-wide text-slate-400">
                          {claim.status}
                        </span>
                      </div>
                      <p className="mt-1.5 truncate text-sm font-semibold text-slate-900">
                        {claimItem?.title || "Report"}
                      </p>
                      <p className="mt-0.5 text-xs text-slate-500">
                        Submitted {formatDate(claim.createdAt)}
                      </p>
                      {claim.status === "REJECTED" && claim.decisionNote && (
                        <p className="mt-1.5 text-xs text-rose-600">
                          {claim.decisionNote}
                        </p>
                      )}
                    </div>

                    <div className="flex shrink-0 gap-2">
                      {claimItem && (
                        <Link to={`/items/${claimItem._id}`}>
                          <Button variant="secondary" className="text-sm">
                            View report
                          </Button>
                        </Link>
                      )}
                      {claim.status === "PENDING" && (
                        <Button
                          type="button"
                          variant="secondary"
                          loading={withdrawingId === claim._id}
                          onClick={() => void handleWithdraw(claim)}
                          className="border-red-200 text-red-700 hover:bg-red-50"
                        >
                          Withdraw
                        </Button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </section>
    </main>
  );
};

export default Dashboard;
