// Non-component helpers for the shared "<Service> Details" form. Kept apart
// from the React component so fast-refresh only sees component exports.
export interface ServiceFormState {
  companyName: string;
  countryOfOrigin: string;
  state: string;
  city: string;
  address: string;
  website: string;
  servicesOffered: string[];
  marketsServed: string[];
  sameAsFullName: boolean;
  sameAsCountry: boolean;
}

export const emptyServiceForm = (): ServiceFormState => ({
  companyName: "",
  countryOfOrigin: "",
  state: "",
  city: "",
  address: "",
  website: "",
  servicesOffered: [],
  marketsServed: [],
  sameAsFullName: false,
  sameAsCountry: false,
});

export const requiredServiceFields: Array<keyof ServiceFormState> = [
  "companyName",
  "countryOfOrigin",
  "state",
  "city",
  "address",
];

export const fieldClassName = (hasError = false) =>
  `h-[42px] w-full rounded-xl border bg-[#f2f4f8] px-3.5 text-[13px] font-pmedium text-slate-700 placeholder:text-slate-500 focus:outline-none focus:ring-2 ${hasError ? "border-rose-500 focus:ring-rose-200" : "border-[#d2d9e5] focus:ring-[#bcd0ff]"}`;

export const selectClassName = (hasError = false) =>
  `h-[42px] w-full appearance-none rounded-xl border bg-[#f2f4f8] px-3.5 pr-10 text-[13px] font-pmedium text-slate-700 focus:outline-none focus:ring-2 ${hasError ? "border-rose-500 focus:ring-rose-200" : "border-[#d2d9e5] focus:ring-[#bcd0ff]"}`;
