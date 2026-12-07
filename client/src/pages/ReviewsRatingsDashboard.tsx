import { useEffect, useMemo, useState, type ReactNode } from "react";
import type { ApexOptions } from "apexcharts";
import { Eye, MessageSquareText, Star, TrendingUp } from "lucide-react";
import { useNavigate } from "react-router-dom";
import DashboardModuleCard from "../components/DashboardModuleCard";
import HeroBanner from "../components/dashboard/HeroBanner";
import DonutChart from "../components/graphs/DonutChart";
import GroupedBarGraph from "../components/graphs/GroupedBarGraph";
import MetricCardGrid, { type MetricCard } from "../components/support/MetricCardGrid";
import SupportDataTable, { type SupportColumn } from "../components/support/SupportDataTable";
import reviewsBannerImage from "../assets/module-banners/reviews-ratings-banner.png";
import api from "../lib/axios";

type ReviewRow = { id: string; caseRef: string; clientName: string; destination: string; rating: number; review: string; submittedAt: string };
type ReviewResponse = { averageRating: number | null; totalReviews: number; reviews: ReviewRow[] };
type ActivityRange = "weekly" | "monthly" | "yearly";

const Panel = ({ title, subtitle, actions, children }: { title: string; subtitle: string; actions?: ReactNode; children: ReactNode }) => (
  <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
    <div className="flex flex-col gap-3 border-b border-slate-100 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
      <div>
        <h2 className="text-[11px] font-pmedium uppercase tracking-[0.08em] text-[#1E3D73]">{title}</h2>
        <p className="mt-1 text-[11px] font-pmedium text-slate-500">{subtitle}</p>
      </div>
      {actions}
    </div>
    {children}
  </section>
);

const ReviewsRatingsDashboard = () => {
  const navigate = useNavigate();
  const [activityRange, setActivityRange] = useState<ActivityRange>("monthly");
  const [activityAnchor] = useState(() => new Date());
  const [data, setData] = useState<ReviewResponse>({ averageRating: null, totalReviews: 0, reviews: [] });
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    api.get("/partners/me/reviews")
      .then(({ data: response }) => { if (active) setData(response?.data || { averageRating: null, totalReviews: 0, reviews: [] }); })
      .catch(() => undefined)
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  const positive = data.reviews.filter((review) => review.rating >= 4).length;
  const attention = data.reviews.filter((review) => review.rating <= 2).length;
  const positiveShare = data.totalReviews ? Math.round((positive / data.totalReviews) * 100) : 0;
  const distribution = [5, 4, 3, 2, 1].map((rating) => data.reviews.filter((review) => review.rating === rating).length);
  const recent = useMemo(() => [...data.reviews].sort((left, right) => new Date(right.submittedAt).getTime() - new Date(left.submittedAt).getTime()).slice(0, 6), [data.reviews]);
  const activity = useMemo(() => {
    const summarize = (start: Date, end: Date, label: string) => {
      const reviews = data.reviews.filter((review) => {
        const submitted = new Date(review.submittedAt);
        return submitted >= start && submitted < end;
      });

      return {
        label,
        count: reviews.length,
        positive: reviews.filter((review) => review.rating >= 4).length,
      };
    };

    if (activityRange === "weekly") {
      const currentWeek = new Date(activityAnchor);
      const mondayOffset = (currentWeek.getDay() + 6) % 7;
      currentWeek.setDate(currentWeek.getDate() - mondayOffset);
      currentWeek.setHours(0, 0, 0, 0);

      return Array.from({ length: 8 }, (_, index) => {
        const start = new Date(currentWeek);
        start.setDate(start.getDate() - (7 - index) * 7);
        const end = new Date(start);
        end.setDate(end.getDate() + 7);
        return summarize(start, end, start.toLocaleDateString("en-US", { month: "short", day: "numeric" }));
      });
    }

    if (activityRange === "yearly") {
      return Array.from({ length: 5 }, (_, index) => {
        const year = activityAnchor.getFullYear() - (4 - index);
        return summarize(new Date(year, 0, 1), new Date(year + 1, 0, 1), String(year));
      });
    }

    return Array.from({ length: 12 }, (_, index) => {
      const start = new Date(activityAnchor.getFullYear(), activityAnchor.getMonth() - (11 - index), 1);
      const end = new Date(start.getFullYear(), start.getMonth() + 1, 1);
      return summarize(start, end, start.toLocaleDateString("en-US", { month: "short" }));
    });
  }, [activityAnchor, activityRange, data.reviews]);

  const activitySubtitle = {
    weekly: "Verified reviews and positive feedback across the last 8 weeks.",
    monthly: "Verified reviews and positive feedback across the last 12 months.",
    yearly: "Verified reviews and positive feedback across the last 5 years.",
  }[activityRange];

  const cards: MetricCard[] = [
    { label: "Average Rating", value: data.averageRating ? `${data.averageRating.toFixed(1)} / 5` : "—", note: `${data.totalReviews} verified reviews`, icon: Star, tone: "bg-amber-50 text-amber-600", accent: "border-l-4 border-l-amber-500", labelTone: "text-amber-600" },
    { label: "Positive Feedback", value: `${positiveShare}%`, note: `${positive} ratings at 4 stars or above`, icon: TrendingUp, tone: "bg-emerald-50 text-emerald-600", accent: "border-l-4 border-l-emerald-500", labelTone: "text-emerald-600" },
    { label: "Five-star Reviews", value: distribution[0], note: "Highest client satisfaction", icon: Star, tone: "bg-blue-50 text-blue-600", accent: "border-l-4 border-l-blue-500", labelTone: "text-blue-600" },
    { label: "Needs Attention", value: attention, note: "Ratings of 1 or 2 stars", icon: MessageSquareText, tone: "bg-rose-50 text-rose-600", accent: "border-l-4 border-l-rose-500", labelTone: "text-rose-600" },
  ];
  const trendOptions: ApexOptions = {
    chart: { toolbar: { show: false }, fontFamily: "Poppins-Regular" },
    plotOptions: { bar: { borderRadius: 4, columnWidth: "55%" } },
    dataLabels: {
      enabled: true,
      formatter: (value) => String(Math.round(Number(value))),
      style: { fontSize: "10px", fontWeight: 600, colors: ["#ffffff"] },
    },
    grid: { borderColor: "#EEF2F7" },
    xaxis: { categories: activity.map((item) => item.label) },
    colors: ["#2563EB", "#10B981"],
    stroke: { show: true, width: 2, colors: ["transparent"] },
  };
  const columns: SupportColumn<ReviewRow>[] = [
    { key: "case", header: "Case", render: (row) => <span className="text-[#1E3D73]">{row.caseRef}</span> },
    { key: "client", header: "Client", render: (row) => row.clientName },
    { key: "rating", header: "Rating", render: (row) => <span className="inline-flex items-center gap-1 text-amber-600"><Star size={13} className="fill-current" /> {row.rating}/5</span> },
    { key: "review", header: "Feedback", className: "min-w-[300px]", render: (row) => <span className="block max-w-[420px] truncate">{row.review}</span> },
    { key: "date", header: "Submitted", render: (row) => new Intl.DateTimeFormat("en", { day: "2-digit", month: "short", year: "numeric" }).format(new Date(row.submittedAt)) },
  ];

  return <div className="flex flex-col gap-4 font-pmedium">
    <HeroBanner image={reviewsBannerImage} titlePrimary="Reviews & Ratings" titleAccent="Dashboard" description="Track verified client feedback, rating quality, and service experience after completed partner cases." tags={["Verified reviews", "Rating health", "Client feedback"]} />
    <MetricCardGrid cards={cards} />
    <section className="my-2"><h2 className="text-sm font-pmedium text-slate-900">Manage reviews and ratings</h2><p className="mt-1 text-[10px] font-pmedium text-slate-500">Open the complete verified feedback register.</p><div className="mt-3 w-full [&>button]:w-full"><DashboardModuleCard icon={<MessageSquareText size={19} />} title="All Reviews" route="/reviews-ratings/all" description="Search, filter, and inspect every completed-case review" color="#2563EB" meta={`${data.totalReviews} verified reviews`} /></div></section>
    <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
      <Panel
        title="Review Activity"
        subtitle={activitySubtitle}
        actions={(
          <div className="inline-flex w-fit rounded-lg border border-slate-200 bg-slate-50 p-1" role="tablist" aria-label="Review activity range">
            {(["weekly", "monthly", "yearly"] as ActivityRange[]).map((range) => (
              <button
                key={range}
                type="button"
                role="tab"
                aria-selected={activityRange === range}
                onClick={() => setActivityRange(range)}
                className={`rounded-md px-3 py-1.5 text-[9px] font-pmedium capitalize transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${activityRange === range ? "bg-blue-600 text-white shadow-sm" : "text-slate-500 hover:bg-white hover:text-slate-800"}`}
              >
                {range}
              </button>
            ))}
          </div>
        )}
      >
        <div className="p-5">
          <GroupedBarGraph
            options={trendOptions}
            series={[
              { name: "All reviews", data: activity.map((item) => item.count) },
              { name: "Positive", data: activity.map((item) => item.positive) },
            ]}
          />
        </div>
      </Panel>
      <Panel title="Rating Distribution" subtitle="Every completed-case review grouped by its submitted score."><div className="p-5">{data.totalReviews ? <DonutChart centerLabel="Reviews" labels={["5 stars", "4 stars", "3 stars", "2 stars", "1 star"]} series={distribution} colors={["#10B981", "#2563EB", "#F59E0B", "#F97316", "#EF4444"]} tooltipValue={distribution.map((count) => `${count} ${count === 1 ? "review" : "reviews"}`)} /> : <p className="flex h-[320px] items-center justify-center text-center text-[11px] text-slate-500">Rating distribution appears after the first completed-case review.</p>}</div></Panel>
    </div>
    <Panel title="Recent Reviews" subtitle="The latest verified client feedback received by this partner account."><SupportDataTable columns={columns} rows={recent} rowKey={(row) => row.id} loading={loading} emptyIcon={MessageSquareText} emptyText="No completed-case reviews yet." compact actions={(row) => <button type="button" onClick={() => navigate(`/reviews-ratings/all?review=${encodeURIComponent(row.id)}`)} className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-50 text-blue-600 hover:bg-blue-100" aria-label={`View review for ${row.caseRef}`}><Eye size={15} /></button>} /></Panel>
  </div>;
};

export default ReviewsRatingsDashboard;
