"use client";

import { useState } from "react";
import type { FilterHubs } from "@/lib/hubs";
import type { AppliedFilter, Facet, FacetOption, Filters } from "./filters";

const COLLAPSED_ROLES = 8;

function FacetGroup({
  title,
  facet,
  options,
  filters,
  onChange,
  collapsible = false,
  noun = "roles",
  pending = false,
  hubs = {},
}: {
  title: string;
  facet: Facet;
  options: FacetOption[];
  filters: Filters;
  onChange: (patch: Partial<Filters>) => void;
  collapsible?: boolean;
  noun?: string;
  /** The counts are from the unfiltered board, until the full list arrives: hide them and disable nothing. */
  pending?: boolean;
  /** The hub page for an option, where it has one, by its value in lower case. */
  hubs?: Record<string, string>;
}) {
  const [expanded, setExpanded] = useState(false);
  const selected = filters[facet];
  const shown =
    collapsible && !expanded
      ? options.filter((o, i) => i < COLLAPSED_ROLES || selected.includes(o.value))
      : options;
  const hiddenCount = options.length - shown.length;

  const toggle = (value: string) =>
    onChange({ [facet]: selected.includes(value) ? selected.filter((v) => v !== value) : [...selected, value] });

  return (
    <fieldset>
      <legend className="text-body font-bold">{title}</legend>
      <div className="mt-3 flex flex-wrap gap-1.5">
        {shown.map((option) => {
          const isOn = selected.includes(option.value);
          const disabled = !pending && !isOn && option.count === 0;
          // A value can come straight from the URL, so "constructor" mustn't find one.
          const key = option.value.toLowerCase();
          const hub = Object.hasOwn(hubs, key) ? hubs[key] : undefined;
          const label = (
            <>
              <span>{option.label}</span>
              {!pending && (
                <span className="count">
                  <span className="sr-only">, </span>
                  {option.count}
                  <span className="sr-only"> jobs</span>
                </span>
              )}
            </>
          );
          // A link to the option's own page, for search engines and for opening it in a new tab. A plain click (or
          // Enter, or Space, as on a button) filters the board instead.
          if (hub && !disabled) {
            return (
              <a
                key={option.value}
                href={hub}
                role="button"
                className="toggle"
                aria-pressed={isOn}
                onClick={(e) => {
                  if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
                  e.preventDefault();
                  toggle(option.value);
                }}
                onKeyDown={(e) => {
                  if (e.key !== " ") return;
                  e.preventDefault();
                  toggle(option.value);
                }}
              >
                {label}
              </a>
            );
          }
          return (
            <button
              key={option.value}
              type="button"
              className="toggle"
              aria-pressed={isOn}
              disabled={disabled}
              onClick={() => toggle(option.value)}
            >
              {label}
            </button>
          );
        })}
      </div>
      {collapsible && (hiddenCount > 0 || expanded) && (
        <button
          type="button"
          className="link mt-3 text-small font-bold"
          aria-expanded={expanded}
          onClick={() => setExpanded((v) => !v)}
        >
          {expanded ? `Show fewer ${noun}` : `Show ${hiddenCount} more ${noun}`}
        </button>
      )}
    </fieldset>
  );
}

function CheckRow({ checked, onChange, children }: { checked: boolean; onChange: (v: boolean) => void; children: React.ReactNode }) {
  return (
    <label className="flex cursor-pointer items-start gap-3 py-1.5">
      <input type="checkbox" className="check" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span>{children}</span>
    </label>
  );
}

function AppliedGroup({
  value,
  count,
  onChange,
}: {
  value: AppliedFilter;
  count: number;
  onChange: (patch: Partial<Filters>) => void;
}) {
  const choices: { value: AppliedFilter; label: string }[] = [
    { value: "only", label: "Only these" },
    { value: "hide", label: "Hide them" },
  ];
  return (
    <fieldset>
      <legend className="text-body font-bold">
        Jobs you applied to <span className="font-normal text-muted tabular-nums">({count})</span>
      </legend>
      <div className="mt-3 flex flex-wrap gap-1.5">
        {choices.map((choice) => {
          const isOn = value === choice.value;
          return (
            <button
              key={choice.value}
              type="button"
              className="toggle"
              aria-pressed={isOn}
              onClick={() => onChange({ applied: isOn ? "all" : choice.value })}
            >
              <span>{choice.label}</span>
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}

export function FilterPanel({
  filters,
  onChange,
  options,
  scamCount,
  appliedCount,
  pending = false,
  hubs,
}: {
  filters: Filters;
  onChange: (patch: Partial<Filters>) => void;
  options: Record<Facet, FacetOption[]>;
  scamCount: number;
  appliedCount: number;
  pending?: boolean;
  hubs: FilterHubs;
}) {
  return (
    <div className="space-y-9">
      {(appliedCount > 0 || filters.applied !== "all") && (
        <AppliedGroup value={filters.applied} count={appliedCount} onChange={onChange} />
      )}
      <FacetGroup title="Role" facet="roles" options={options.roles} filters={filters} onChange={onChange} pending={pending} hubs={hubs.roles} collapsible />
      <FacetGroup title="Experience" facet="levels" options={options.levels} filters={filters} onChange={onChange} pending={pending} />
      <FacetGroup title="Work mode" facet="modes" options={options.modes} filters={filters} onChange={onChange} pending={pending} />
      <FacetGroup
        title="Remote region"
        facet="regions"
        options={options.regions}
        filters={filters}
        onChange={onChange}
        pending={pending}
        hubs={hubs.regions}
        collapsible
        noun="regions"
      />
      <FacetGroup title="Pay" facet="pay" options={options.pay} filters={filters} onChange={onChange} pending={pending} />
      <FacetGroup
        title="Language"
        facet="languages"
        options={options.languages}
        filters={filters}
        onChange={onChange}
        pending={pending}
        collapsible
        noun="languages"
      />
      <FacetGroup title="Test task" facet="tests" options={options.tests} filters={filters} onChange={onChange} pending={pending} />
      <fieldset>
        <legend className="text-body font-bold">More</legend>
        <div className="mt-2">
          <CheckRow checked={filters.hideCommission} onChange={(v) => onChange({ hideCommission: v })}>
            Hide commission-only jobs
          </CheckRow>
          <CheckRow checked={filters.hideNative} onChange={(v) => onChange({ hideNative: v })}>
            Hide jobs that need a native speaker
          </CheckRow>
          <CheckRow checked={filters.showScams} onChange={(v) => onChange({ showScams: v })}>
            Show likely scams
            {scamCount > 0 && <span className="text-muted"> ({scamCount})</span>}
          </CheckRow>
        </div>
      </fieldset>
    </div>
  );
}
