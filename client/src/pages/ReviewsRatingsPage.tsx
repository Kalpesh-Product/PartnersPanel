import { useEffect, useMemo, useState } from "react";
import { ArrowRight, Eye, MessageSquareText, Star, TrendingUp, UsersRound, X } from "lucide-react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import MetricCardGrid, { type MetricCard } from "../components/support/MetricCardGrid";
import ModuleHeader from "../components/support/ModuleHeader";
import SupportDataTable, { type SupportColumn } from "../components/support/SupportDataTable";
import api from "../lib/axios";
import { getErrorMessage } from "../lib/getErrorMessage";

type ReviewRow = { id: string; caseRef: string; service: string; partnerName: string; clientName: string; destination: string; rating: number; review: string; submittedAt: string };
type ReviewResponse = { averageRating: number | null; totalReviews: number; reviews: ReviewRow[] };

const RatingStars = ({ rating }: { rating: number }) => (
  <span className="inline-flex items-center gap-0.5" aria-label={`${rating} out of 5 stars`}>
    {[1, 2, 3, 4, 5].map((value) => <Star key={value} size={13} className={value <= rating ? "fill-amber-400 text-amber-400" : "text-slate-200"} aria-hidden="true" />)}
  </span>
);

const ReviewsRatingsPage = () => {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [loadedAt] = useState(() => Date.now());
  const [data, setData] = useState<ReviewResponse>({ averageRating: null, totalReviews: 0, reviews: [] });
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [ratingFilter, setRatingFilter] = useState("all");

  useEffect(() => {
    let active = true;
    api.get("/partners/me/reviews")
      .then(({ data: response }) => { if (active) setData(response?.data || { averageRating: null, totalReviews: 0, reviews: [] }); })
      .catch((error) => { if (active) toast.error(getErrorMessage(error, "Could not load reviews and ratings.")); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  const reviewId = searchParams.get("review") || "";
  const selectedReview = useMemo(
    () => data.reviews.find((review) => review.id === reviewId) || null,
    [data.reviews, reviewId],
  );

  const openReview = (review: ReviewRow) => {
    const next = new URLSearchParams(searchParams);
    next.set("review", review.id);
    setSearchParams(next, { replace: true });
  };
  const closeReview = () => {
    const next = new URLSearchParams(searchParams);
    next.delete("review");
    setSearchParams(next, { replace: true });
  };

  const fiveStarReviews = data.reviews.filter((review) => review.rating === 5).length;
  const recentReviews = data.reviews.filter((review) => loadedAt - new Date(review.submittedAt).getTime() <= 30 * 24 * 60 * 60 * 1000).length;
  const positiveReviews = data.reviews.filter((review) => review.rating >= 4).length;
  const positiveShare = data.totalReviews ? Math.round((positiveReviews / data.totalReviews) * 100) : 0;
  const rows = useMemo(() => {
    const query = search.trim().toLowerCase();
    return data.reviews.filter((review) => {
      const matchesSearch = !query || [review.caseRef, review.clientName, review.destination, review.review].some((value) => String(value || "").toLowerCase().includes(query));
      return matchesSearch && (ratingFilter === "all" || review.rating === Number(ratingFilter));
    });
  }, [data.reviews, ratingFilter, search]);

  const cards: MetricCard[] = [
    { label: "Average Rating", value: data.averageRating ? `${data.averageRating.toFixed(1)} / 5` : "—", note: `${data.totalReviews} verified reviews`, icon: Star, tone: "bg-amber-50 text-amber-600", accent: "border-l-4 border-l-amber-500", labelTone: "text-amber-600" },
    { label: "Positive Feedback", value: `${positiveShare}%`, note: "Ratings of 4 stars or higher", icon: TrendingUp, tone: "bg-emerald-50 text-emerald-600", accent: "border-l-4 border-l-emerald-500", labelTone: "text-emerald-600" },
    { label: "Five-star Reviews", value: fiveStarReviews, note: "Top client experiences", icon: UsersRound, tone: "bg-blue-50 text-blue-600", accent: "border-l-4 border-l-blue-500", labelTone: "text-blue-600" },
    { label: "Last 30 Days", value: recentReviews, note: "Recently submitted reviews", icon: MessageSquareText, tone: "bg-violet-50 text-violet-600", accent: "border-l-4 border-l-violet-500", labelTone: "text-violet-600" },
  ];
  const columns: SupportColumn<ReviewRow>[] = [
    { key: "case", header: "Case", render: (row) => <span className="text-[#1E3D73]">{row.caseRef}</span> },
    { key: "client", header: "Client", render: (row) => row.clientName },
    { key: "destination", header: "Destination", render: (row) => row.destination || "—" },
    { key: "rating", header: "Rating", render: (row) => <RatingStars rating={row.rating} /> },
    { key: "review", header: "Review", className: "min-w-[360px] whitespace-normal", render: (row) => <p className="max-w-xl whitespace-normal leading-5 text-slate-600">{row.review}</p> },
    { key: "date", header: "Submitted", render: (row) => new Intl.DateTimeFormat("en", { day: "2-digit", month: "short", year: "numeric" }).format(new Date(row.submittedAt)) },
  ];

  return <div className="flex flex-col gap-4 font-pmedium">
    <ModuleHeader icon={Star} title="All Reviews" subtitle="Search, filter, and inspect verified feedback from completed Value Added Service cases." />
    <MetricCardGrid cards={cards} />
    <SupportDataTable columns={columns} rows={rows} rowKey={(row) => row.id} loading={loading} searchValue={search} onSearchChange={setSearch} searchPlaceholder="Search case, client, destination or feedback..." filters={<select value={ratingFilter} onChange={(event) => setRatingFilter(event.target.value)} className="h-10 rounded-lg border border-slate-200 bg-white px-3 text-[11px] text-slate-600 outline-none focus:border-blue-500"><option value="all">All ratings</option>{[5, 4, 3, 2, 1].map((rating) => <option key={rating} value={rating}>{rating} stars</option>)}</select>} emptyIcon={MessageSquareText} emptyText="Completed client reviews will appear here." actions={(review) => <button type="button" onClick={() => openReview(review)} className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-50 text-blue-600 hover:bg-blue-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500" aria-label={`View review for ${review.caseRef}`}><Eye size={15} /></button>} />

    {selectedReview ? <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 p-4" role="dialog" aria-modal="true" aria-labelledby="review-dialog-title" onMouseDown={(event) => { if (event.target === event.currentTarget) closeReview(); }}>
      <section className="max-h-[88vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white shadow-2xl">
        <header className="flex items-start justify-between gap-4 border-b border-slate-100 px-6 py-5">
          <div><h2 id="review-dialog-title" className="text-lg text-slate-900">Review for {selectedReview.caseRef}</h2><p className="mt-1 text-[10px] text-slate-500">Verified feedback from a completed partner service case.</p></div>
          <button type="button" onClick={closeReview} className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-500 hover:bg-slate-200" aria-label="Close review details"><X size={17} /></button>
        </header>
        <div className="space-y-5 p-6">
          <div className="flex flex-col gap-4 rounded-xl border border-amber-100 bg-amber-50 p-4 sm:flex-row sm:items-center sm:justify-between"><div><p className="text-[10px] uppercase tracking-[0.08em] text-amber-700">Client rating</p><div className="mt-2"><RatingStars rating={selectedReview.rating} /></div></div><p className="text-2xl text-amber-700">{selectedReview.rating.toFixed(1)} / 5</p></div>
          <dl className="grid grid-cols-1 gap-4 text-[11px] sm:grid-cols-2">
            <div><dt className="text-slate-400">Client</dt><dd className="mt-1 text-slate-800">{selectedReview.clientName}</dd></div>
            <div><dt className="text-slate-400">Destination</dt><dd className="mt-1 text-slate-800">{selectedReview.destination || "—"}</dd></div>
            <div><dt className="text-slate-400">Case reference</dt><dd className="mt-1 text-slate-800">{selectedReview.caseRef}</dd></div>
            <div><dt className="text-slate-400">Submitted</dt><dd className="mt-1 text-slate-800">{new Intl.DateTimeFormat("en", { day: "2-digit", month: "long", year: "numeric" }).format(new Date(selectedReview.submittedAt))}</dd></div>
          </dl>
          <div><p className="text-[10px] uppercase tracking-[0.08em] text-slate-400">Client feedback</p><p className="mt-2 whitespace-pre-wrap rounded-xl border border-slate-200 bg-slate-50 p-4 text-[12px] leading-6 text-slate-700">{selectedReview.review}</p></div>
          <div className="flex justify-end gap-2"><button type="button" onClick={closeReview} className="rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-[10px] text-slate-600 hover:bg-slate-50">Close</button>{selectedReview.service === "visaPartner" ? <button type="button" onClick={() => navigate(`/services/visaPartner/leads/${selectedReview.caseRef}`)} className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-[10px] text-white hover:bg-blue-700">Open Original Case <ArrowRight size={13} /></button> : null}</div>
        </div>
      </section>
    </div> : null}
  </div>;
};

export default ReviewsRatingsPage;
