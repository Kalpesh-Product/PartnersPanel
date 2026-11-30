import { City, Country, State } from "country-state-city";
import { ChevronDown } from "lucide-react";
import CheckboxMultiSelect from "./CheckboxMultiSelect";
import CountryMultiSelect from "./CountryMultiSelect";
import CountrySingleSelect from "./CountrySingleSelect";
import {
  SERVICE_DESCRIPTIONS,
  SERVICE_LABELS,
  SERVICE_OFFERED_OPTIONS,
  type PartnerService,
} from "../lib/partnerServices";
import { fieldClassName, selectClassName, type ServiceFormState } from "../lib/serviceDetailsForm";

// Shared copy of the "<Service> Details" block from Create Partner Account.
// Both the full setup page and the Request Access modal use this exact form so
// the fields, validation and dropdown behaviour stay in sync.
const countries = Country.getAllCountries();

const SelectChevron = () => (
  <ChevronDown aria-hidden="true" size={16} className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-[#8d99ad]" />
);

export const FieldLabel = ({ children, required = false }: { children: string; required?: boolean }) => (
  <label className="mb-2 text-[10px] font-pmedium uppercase tracking-[0.16em] text-[#3d4d67] md:text-xs">
    {children}{required ? <span className="ml-0.5 text-rose-500">*</span> : null}
  </label>
);

export const FieldError = ({ children }: { children: string }) => (
  <p className="mt-1 text-[11px] font-pmedium text-rose-600">{children}</p>
);

interface ServiceDetailsFieldsProps {
  service: PartnerService;
  value: ServiceFormState;
  fullName: string;
  currentCountry: string;
  showValidationErrors: boolean;
  onChange: (field: keyof ServiceFormState, next: string | string[] | boolean) => void;
  showHeading?: boolean;
}

const ServiceDetailsFields = ({
  service,
  value,
  fullName,
  currentCountry,
  showValidationErrors,
  onChange,
  showHeading = true,
}: ServiceDetailsFieldsProps) => {
  const selectedCountry = countries.find((country) => country.name === value.countryOfOrigin);
  const states = selectedCountry ? State.getStatesOfCountry(selectedCountry.isoCode) : [];
  const selectedState = states.find((state) => state.name === value.state);
  const cities = selectedCountry && selectedState ? City.getCitiesOfState(selectedCountry.isoCode, selectedState.isoCode) : [];
  const servicesOfferedOptions = SERVICE_OFFERED_OPTIONS[service];

  const isMissing = (field: keyof ServiceFormState) =>
    showValidationErrors && typeof value[field] === "string" && !String(value[field] || "").length;

  const toggleSameAsFullName = (checked: boolean) => {
    onChange("sameAsFullName", checked);
    if (checked) onChange("companyName", fullName);
  };

  const toggleSameAsCountry = (checked: boolean) => {
    onChange("sameAsCountry", checked);
    if (checked) {
      onChange("countryOfOrigin", currentCountry);
      onChange("state", "");
      onChange("city", "");
    }
  };

  return (
    <section>
      {showHeading ? (
        <div className="mb-4 border-b border-[#e1e6ef] pb-3">
          <h2 className="text-lg font-pmedium text-[#233552]">{SERVICE_LABELS[service]} Details</h2>
          <p className="mt-1 text-[13px] font-pmedium text-[#63738d]">{SERVICE_DESCRIPTIONS[service]}</p>
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-3 md:grid-cols-2 md:gap-5 font-pmedium">
        <div className="flex flex-col">
          <FieldLabel required>Company Name</FieldLabel>
          <input
            placeholder="Enter company name"
            value={value.companyName}
            disabled={value.sameAsFullName}
            onChange={(event) => onChange("companyName", event.target.value)}
            className={`${fieldClassName(isMissing("companyName"))} ${value.sameAsFullName ? "opacity-70" : ""}`}
          />
          {isMissing("companyName") ? <FieldError>Company name is required.</FieldError> : null}
        </div>
        <div className="flex flex-col">
          <FieldLabel required>Country of Origin</FieldLabel>
          <CountrySingleSelect
            value={value.countryOfOrigin}
            disabled={value.sameAsCountry}
            hasError={isMissing("countryOfOrigin")}
            onChange={(next) => {
              onChange("countryOfOrigin", next);
              onChange("state", "");
              onChange("city", "");
            }}
          />
          {isMissing("countryOfOrigin") ? <FieldError>Country is required.</FieldError> : null}
        </div>

        <label className="-mt-1.5 flex items-center gap-2 text-[12px] font-pmedium text-[#63738d]">
          <input type="checkbox" checked={value.sameAsFullName} onChange={(event) => toggleSameAsFullName(event.target.checked)} className="h-3.5 w-3.5 accent-[#2d67f0]" />
          Same as Full Name
        </label>
        <label className="-mt-1.5 flex items-center gap-2 text-[12px] font-pmedium text-[#63738d]">
          <input type="checkbox" checked={value.sameAsCountry} onChange={(event) => toggleSameAsCountry(event.target.checked)} className="h-3.5 w-3.5 accent-[#2d67f0]" />
          Same as country
        </label>

        <div className="flex flex-col">
          <FieldLabel required>State</FieldLabel>
          <div className="relative">
            <select
              value={value.state}
              disabled={!selectedCountry}
              onChange={(event) => {
                onChange("state", event.target.value);
                onChange("city", "");
              }}
              className={selectClassName(isMissing("state"))}
            >
              <option value="">Select state</option>
              {states.map((state) => (
                <option key={state.isoCode} value={state.name}>{state.name}</option>
              ))}
            </select>
            <SelectChevron />
          </div>
          {isMissing("state") ? <FieldError>State is required.</FieldError> : null}
        </div>
        <div className="flex flex-col">
          <FieldLabel required>City</FieldLabel>
          <div className="relative">
            <select
              value={value.city}
              disabled={!selectedState}
              onChange={(event) => onChange("city", event.target.value)}
              className={selectClassName(isMissing("city"))}
            >
              <option value="">Select city</option>
              {cities.map((city) => (
                <option key={city.name} value={city.name}>{city.name}</option>
              ))}
            </select>
            <SelectChevron />
          </div>
          {isMissing("city") ? <FieldError>City is required.</FieldError> : null}
        </div>

        <div className="flex flex-col">
          <FieldLabel required>Address</FieldLabel>
          <input
            placeholder="Enter your address"
            value={value.address}
            onChange={(event) => onChange("address", event.target.value)}
            className={fieldClassName(isMissing("address"))}
          />
          {isMissing("address") ? <FieldError>Address is required.</FieldError> : null}
        </div>
        <div className="flex flex-col">
          <FieldLabel>Website</FieldLabel>
          <input
            type="url"
            placeholder="Enter website URL"
            value={value.website}
            onChange={(event) => onChange("website", event.target.value)}
            className={fieldClassName()}
          />
        </div>

        <div className="flex flex-col">
          <FieldLabel required={Boolean(servicesOfferedOptions)}>Services Offered</FieldLabel>
          {servicesOfferedOptions ? (
            <CheckboxMultiSelect
              options={servicesOfferedOptions}
              value={value.servicesOffered}
              onChange={(next) => onChange("servicesOffered", next)}
              placeholder="Select services offered"
            />
          ) : (
            <div className="flex h-[42px] w-full items-center rounded-xl border border-[#d2d9e5] bg-[#f2f4f8] px-3.5 text-[13px] font-pmedium text-slate-500 opacity-70">
              Coming soon
            </div>
          )}
        </div>
        <div className="flex flex-col">
          <FieldLabel required>Countries of Expertise</FieldLabel>
          <CountryMultiSelect value={value.marketsServed} onChange={(next) => onChange("marketsServed", next)} />
        </div>
      </div>
    </section>
  );
};

export default ServiceDetailsFields;
