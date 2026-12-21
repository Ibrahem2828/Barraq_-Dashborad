import {createElement} from "react";
import {renderToStaticMarkup} from "react-dom/server";
import {beforeEach, describe, expect, it, vi} from "vitest";
import {getDictionary} from "@/lib/i18n/dictionaries";
import {checkedProfile,checkedReport,fraction,validPeriod,type Insights,type Student} from "./insightModel";
import {InsightsDashboard} from "./InsightsDashboard";
import {Payments} from "@/components/data/Payments";

const state=vi.hoisted(()=>({locale:"ar" as "ar"|"en", result:{} as Record<string,unknown>,permissions:["analytics.view"]}));
vi.mock("@/lib/i18n/useDictionary",()=>({useLocale:()=>state.locale,useDictionary:()=>getDictionary(state.locale)}));
vi.mock("@/components/providers/AdminProvider",()=>({useAdmin:()=>({admin:{id:5,is_superuser:false,permissions:state.permissions,scopes:[{type:"global"}]}})}));
vi.mock("@tanstack/react-query",()=>({useQuery:()=>state.result}));
const empty={events:0,users:0};
function fixture():Insights {
  return {start:"2026-03-01",end:"2026-03-07",timezone:"Asia/Damascus",free_to_paid:0,
    counts:{registered_now:1,verified_now:1,daily:0,weekly:0,active:0,inactive:1,previous:0,retained:0},
    funnel:{signups:1,verified:1,setup:0,activated:0},
    focus:empty,plans:empty,jobs:empty,summaries:empty,cash:null,ratings:null,
    operations:{tokens:null,timed:0,metered:0,estimated_usd:null,estimated_jobs:0,mean_seconds:null,
      dispatch_failed_now:0,status:{},errors:{},models:[],more_models:false,failures:[]}};
}
const render=()=>renderToStaticMarkup(createElement(InsightsDashboard));
beforeEach(()=>{state.locale="ar";state.result={data:fixture()};state.permissions=["analytics.view"];});

describe("insights",()=>{
  it("uses calendar days including leap day, bounded through 90 inclusive dates",()=>{
    expect(validPeriod({start:"2024-01-01",end:"2024-03-30"})).toBe(true);
    expect(validPeriod({start:"2024-01-01",end:"2024-03-31"})).toBe(false);
    expect(validPeriod({start:"2026-02-29",end:"2026-03-02"})).toBe(false);
    expect(validPeriod({start:"2026-03-03",end:"2026-03-02"})).toBe(false);
  });
  it("distinguishes a zero rate from an empty cohort",()=>{
    expect(fraction(0,0,"en")).toBeNull();
    expect(fraction(0,1,"en")).toBe("0%");
    expect(fraction(3,2,"en")).toBeNull();
  });
  it("fails closed on a malformed report or impossible retention",()=>{
    const r=fixture();
    expect(checkedReport(r)).toBe(r);
    r.counts.retained=2;
    expect(()=>checkedReport(r)).toThrow();
    expect(()=>checkedReport(fixture(),{start:"2026-03-02",end:r.end})).toThrow();
  });
  it("rejects amounts missing supporting postings",()=>{
    const r=fixture();
    r.cash={collections:[{amount:"1.00",currency:"TST",matched:0,payments:1}],low_now:0,low_threshold:5,pending_now:0,paying_signups:0};
    expect(()=>checkedReport(r)).toThrow();
    r.cash.collections[0].amount=null;
    state.result={data:checkedReport(r)};
    expect(render()).toContain("اختلاف في الدفتر");
  });
  it("rejects cross-account results and inconsistent wallet amounts",()=>{
    const p={id:1,timeline:[],more:false,features:{jobs:0,summaries:0,plans:0,focus:0},
      cash:{balance:20,available:20,reserved:5,payments:0}} as unknown as Student;
    expect(()=>checkedProfile(p,2)).toThrow();
    expect(()=>checkedProfile(p,1)).toThrow();
  });
  it("announces loading and discards stale numbers on error",()=>{
    state.result={isFetching:true};
    expect(render()).toContain('aria-busy="true"');
    state.result={isError:true,data:fixture()};
    const html=render();
    expect(html).toContain('role="alert"');
    expect(html).not.toContain("حسابات الطلاب");
  });
  it("renders localized date fields, unavailable data and selected section",()=>{
    const html=render();
    expect(html).toContain('aria-pressed="true"');
    expect(html).toContain('type="date"');
    expect(html).toContain("غير متاح");
    expect(html).not.toContain("ملف الطالب");
    state.permissions.push("users.view","students.view");
    expect(render()).toContain("ملف الطالب");
    state.locale="en";
    expect(render()).toContain("Student 360");
  });
  it("separates payment review from financial export",()=>{
    const payments=()=>renderToStaticMarkup(createElement(Payments));
    expect(payments()).toBe("");
    state.permissions=["payments.export"];
    expect(payments()).toContain("JSON");
    expect(payments()).not.toContain("قيد المراجعة");
    state.permissions=["payments.review"];
    expect(payments()).not.toContain("JSON");
    expect(payments()).toContain("قيد المراجعة");
  });
});
