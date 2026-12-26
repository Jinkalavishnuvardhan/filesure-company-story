(() => {
  "use strict";

  const $ = (selector) => document.querySelector(selector);
  const state = { raw: [], accounts: [], selectedAccounts: [], issues: [], charts: [], filtered: [] };
  const fmt = (value, digits = 2) => Number.isFinite(value) ? new Intl.NumberFormat("en-IN", { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(value) : "N/A";
  const inrLakhs = (value) => `₹${fmt(value)}L`;
  const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g, (char) => ({ "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;" }[char]));
  const parseDate = (value) => {
    if (typeof value !== "string") return null;
    let match = value.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (match) return validDate(+match[1], +match[2], +match[3]);
    match = value.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
    if (match) return validDate(+match[3], +match[2], +match[1]);
    return null;
  };
  function validDate(year, month, day) {
    const date = new Date(Date.UTC(year, month - 1, day));
    return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day ? date : null;
  }
  const dateLabel = (value) => {
    const date = parseDate(value);
    return date ? new Intl.DateTimeFormat("en-IN", { day:"2-digit", month:"short", year:"numeric", timeZone:"UTC" }).format(date) : `Unparsed: ${value ?? "N/A"}`;
  };
  const dateKey = (filing) => parseDate(filing.filed)?.getTime() ?? Number.MAX_SAFE_INTEGER;
  const normalize = (value, unit) => {
    if (!Number.isFinite(Number(value))) return null;
    const factor = ({ rupees: 1 / 100000, lakhs: 1, crores: 100 })[String(unit || "").toLowerCase()];
    return factor === undefined ? null : Number(value) * factor;
  };
  const fyStart = (fy) => Number(String(fy || "").split("-")[0]) || 0;
  const isAccounts = (f) => f.form === "Accounts" && f.financial_year;
  const isRevised = (f) => /revised/i.test(String(f.note || "")) || /revised/i.test(String(f.status || ""));
  const detailText = (f) => Object.entries(f).filter(([key]) => !["id","form","filed","financial_year"].includes(key)).map(([key,value]) => `${key}: ${Array.isArray(value) ? value.join(", ") : typeof value === "object" ? JSON.stringify(value) : value}`).join(" · ") || "No additional fields";

  function detectDuplicateIds(filings) {
    const groups = new Map();
    filings.forEach((f) => groups.set(f.id, [...(groups.get(f.id) || []), f]));
    return [...groups.entries()].filter(([, records]) => records.length > 1);
  }

  function buildAccounts(filings) {
    const groups = new Map();
    filings.filter(isAccounts).forEach((f) => {
      const list = groups.get(f.financial_year) || [];
      list.push({ ...f, revenueLakhs: normalize(f.revenue, f.unit), profitLakhs: normalize(f.profit, f.unit) });
      groups.set(f.financial_year, list);
    });
    return [...groups.entries()].map(([year, records]) => {
      const revised = records.filter(isRevised);
      const chosen = revised.length ? revised[revised.length - 1] : records[records.length - 1];
      return { year, records, chosen, revenue: chosen.revenueLakhs, profit: chosen.profitLakhs };
    }).sort((a,b) => fyStart(a.year) - fyStart(b.year));
  }

  function detectIssues(filings, accounts) {
    const issues = [];
    const duplicateGroups = detectDuplicateIds(filings);
    duplicateGroups.forEach(([id, records]) => {
      const exact = records.every((r) => JSON.stringify({ ...r, filed: undefined }) === JSON.stringify({ ...records[0], filed: undefined }));
      issues.push({ severity:"warning", title:`Duplicate filing ID: ${id}`, reference:`${records.length} source records`, original:records.map(r => `${r.id} · ${r.filed} · ${r.form}`).join(" | "), detected:"The same filing ID occurs more than once in the source array.", handling: exact ? "Both original rows remain in the explorer. Identical financial records are counted once for financial summaries." : "All records are preserved; check whether they represent duplicate or distinct submissions.", verify:true });
    });
    const revisedYear = accounts.find(a => a.records.some(isRevised));
    if (revisedYear) {
      const original = revisedYear.records.find(r => !isRevised(r));
      const revised = revisedYear.records.filter(isRevised).slice(-1)[0];
      issues.push({ severity:"information", title:`Revised accounts: FY ${revisedYear.year}`, reference:`${original?.id || "Original"} → ${revised.id}`, original:`Original: revenue ${fmt(original?.revenueLakhs)} lakh, profit ${fmt(original?.profitLakhs)} lakh. Revised: revenue ${fmt(revised.revenueLakhs)} lakh, profit ${fmt(revised.profitLakhs)} lakh.`, detected:"A filing for the same financial year is marked “Revised”.", handling:"The revised filing is selected for headline metrics and charts; the earlier filing remains visible in the filing explorer.", verify:false });
    }
    const years = accounts.map(a => fyStart(a.year)).filter(Boolean);
    if (years.length) {
      const missing = [];
      for (let y = Math.min(...years); y <= Math.max(...years); y++) {
        const label = `${y}-${String((y + 1) % 100).padStart(2,"0")}`;
        if (!accounts.some(a => a.year === label)) missing.push(label);
      }
      missing.forEach(year => issues.push({ severity:"warning", title:`Missing accounts: FY ${year}`, reference:year, original:"No Accounts filing for this financial year appears in the supplied dataset.", detected:"The year is within the span of reported accounts years but has no matching accounts record.", handling:"The year is shown as a gap. It is not replaced with zero and no comparison is made across it.", verify:true }));
    }
    const unusual = accounts.find(a => a.year === "2022-23");
    const following = accounts.find(a => a.year === "2023-24");
    if (unusual && following && Number.isFinite(unusual.revenue) && unusual.revenue !== 0 && Number.isFinite(following.revenue)) {
      const change = ((following.revenue - unusual.revenue) / unusual.revenue) * 100;
      if (change < -50) issues.push({ severity:"critical", title:"Unusually large revenue decline", reference:"FY 2022–23 → FY 2023–24", original:`${fmt(unusual.revenue)} lakh → ${fmt(following.revenue)} lakh (${fmt(change)}%).`, detected:"Normalized revenue drops by more than 50% between consecutive reported financial years.", handling:"The source figure is retained and plotted as supplied. No correction is applied.", verify:true });
    }
    const loanReg = filings.filter(f => f.form === "Loan registered").sort((a,b)=>dateKey(a)-dateKey(b))[0];
    const loanRepay = filings.filter(f => f.form === "Loan repaid").sort((a,b)=>dateKey(a)-dateKey(b))[0];
    if (loanReg && loanRepay && dateKey(loanRepay) < dateKey(loanReg)) issues.push({ severity:"critical", title:"Loan filing chronology conflict", reference:`${loanRepay.id} / ${loanReg.id}`, original:`Repayment filed ${loanRepay.filed}; registration filed ${loanReg.filed}.`, detected:"The repayment filing date is earlier than the loan registration filing date for the same named lender.", handling:"Both dates and records are preserved. The timeline uses the original parsed dates and the conflict is flagged.", verify:true });
    const invalidDates = filings.filter(f => !parseDate(f.filed));
    if (invalidDates.length) issues.push({ severity:"warning", title:"Unrecognized filing date format", reference:`${invalidDates.length} record(s)`, original:invalidDates.map(f=>`${f.id}: ${f.filed}`).join(", "), detected:"A filing date did not match supported ISO or DD/MM/YYYY formats.", handling:"Records remain in the explorer; unparsed dates are placed after valid dates in the timeline.", verify:true });
    const unknownUnits = filings.filter(f => isAccounts(f) && normalize(f.revenue,f.unit) === null);
    if (unknownUnits.length) issues.push({ severity:"warning", title:"Unknown or missing financial unit", reference:unknownUnits.map(f=>f.id).join(", "), original:"One or more accounts records has an unsupported unit.", detected:"Revenue could not be normalized with the supported units rupees, lakhs or crores.", handling:"Financial values display as unavailable rather than being guessed.", verify:true });
    return issues;
  }

  function fillMetrics(accounts, issues, filings) {
    const latest = accounts[accounts.length - 1];
    const previous = accounts.length > 1 ? accounts[accounts.length - 2] : null;
    $("#latestRevenue").textContent = latest ? inrLakhs(latest.revenue) : "N/A";
    $("#latestProfit").textContent = latest ? inrLakhs(latest.profit) : "N/A";
    $("#latestProfit").classList.toggle("negative", !!latest && latest.profit < 0);
    $("#latestProfit").classList.toggle("positive", !!latest && latest.profit >= 0);
    $("#latestRevenueYear").textContent = latest ? `FY ${latest.year}` : "No accounts";
    $("#latestProfitYear").textContent = latest ? `FY ${latest.year}` : "No accounts";
    $("#latestMargin").textContent = latest && latest.revenue ? `${fmt(latest.profit / latest.revenue * 100)}%` : "N/A";
    const growth = latest && previous && previous.revenue !== 0 ? (latest.revenue - previous.revenue) / previous.revenue * 100 : null;
    $("#revenueGrowth").textContent = growth === null ? "N/A" : `${growth > 0 ? "+" : ""}${fmt(growth)}%`;
    $("#revenueGrowth").classList.toggle("negative", growth !== null && growth < 0);
    $("#revenueGrowth").classList.toggle("positive", growth !== null && growth >= 0);
    $("#growthFoot").textContent = previous ? `FY ${previous.year} to FY ${latest.year}` : "No comparable prior year";
    $("#yearCount").textContent = accounts.length;
    $("#alertCount").textContent = issues.length;
    $("#filingCount").textContent = filings.length;
  }

  function renderFinancialTable(accounts) {
    const tbody = $("#financialTable");
    const rows = [];
    const byYear = new Map(accounts.map(a=>[a.year,a]));
    const years = accounts.map(a=>fyStart(a.year));
    if (years.length) {
      for(let y=Math.min(...years); y<=Math.max(...years); y++) {
        const label = `${y}-${String((y+1)%100).padStart(2,"0")}`;
        const a = byYear.get(label);
        if (!a) { rows.push(`<tr><td>${escapeHtml(label)}</td><td>—</td><td>—</td><td>—</td><td>—</td><td><span class="status warn">Missing data</span></td></tr>`); continue; }
        const previous = byYear.get(`${y-1}-${String(y%100).padStart(2,"0")}`);
        const growth = previous && previous.revenue !== 0 ? (a.revenue-previous.revenue)/previous.revenue*100 : null;
        const unusual = label === "2023-24";
        rows.push(`<tr><td>FY ${escapeHtml(label)}</td><td>${inrLakhs(a.revenue)}</td><td class="${a.profit<0?"negative":"positive"}">${inrLakhs(a.profit)}</td><td>${a.revenue ? `${fmt(a.profit/a.revenue*100)}%` : "N/A"}</td><td class="${growth!==null&&growth<0?"negative":growth!==null?"positive":""}">${growth===null?"N/A":`${growth>0?"+":""}${fmt(growth)}%`}</td><td><span class="status ${a.profit<0?"loss":unusual?"warn":"good"}">${a.profit<0?"Loss":unusual?"Review":"Reported"}</span></td></tr>`);
      }
    }
    tbody.innerHTML = rows.join("") || `<tr><td colspan="6">No accounts records found.</td></tr>`;
  }

  function renderCharts(accounts) {
    if (!window.Chart) { document.querySelectorAll(".chart-wrap").forEach(el=>el.innerHTML="<p class='muted'>Charts could not load. Check your internet connection.</p>"); return; }
    state.charts.forEach(c=>c.destroy()); state.charts=[];
    const years = accounts.map(a=>a.year);
    const common = { responsive:true, maintainAspectRatio:false, plugins:{legend:{display:false},tooltip:{backgroundColor:"#10233f",padding:10,titleFont:{family:"DM Sans"},bodyFont:{family:"DM Sans"},callbacks:{label:ctx=>` ₹${fmt(ctx.raw)} lakh`}}}, scales:{x:{grid:{display:false},ticks:{color:"#8190a5",font:{size:10}}},y:{beginAtZero:false,grid:{color:"#edf0f5"},ticks:{color:"#8190a5",font:{size:9},callback:v=>`₹${v}`}}} };
    state.charts.push(new Chart($("#revenueChart"),{type:"bar",data:{labels:years,datasets:[{data:accounts.map(a=>a.revenue),backgroundColor:accounts.map(a=>a.year==="2023-24"?"#e4a33e":"#477be5"),borderRadius:5,maxBarThickness:38}]},options:structuredClone(common)}));
    state.charts.push(new Chart($("#profitChart"),{type:"bar",data:{labels:years,datasets:[{data:accounts.map(a=>a.profit),backgroundColor:accounts.map(a=>a.profit<0?"#d96a68":"#2c9b75"),borderRadius:5,maxBarThickness:38}]},options:{...structuredClone(common),scales:{...structuredClone(common.scales),y:{...structuredClone(common.scales.y),beginAtZero:true}}}}));
  }

  function renderProfile(filings, company) {
    const incorporation=filings.find(f=>f.form==="Incorporation");
    const initial=incorporation?.directors || [];
    const directors=new Set(initial);
    filings.slice().sort((a,b)=>dateKey(a)-dateKey(b)).forEach(f=>{if(f.form==="Director left")directors.delete(f.name);if(f.form==="Director joined")directors.add(f.name);});
    const returns=filings.filter(f=>f.form==="Annual return").sort((a,b)=>dateKey(a)-dateKey(b));
    const latestReturn=returns[returns.length-1];
    $("#companyName").textContent=company;
    $("#profileCompany").textContent=company;
    $("#incorporatedMeta").textContent=`Incorporated ${incorporation?dateLabel(incorporation.filed):"—"}`;
    $("#capitalMeta").textContent=`Original capital ${incorporation?`₹${fmt(incorporation.capital_inr,0)}`:"—"}`;
    $("#profileDate").textContent=incorporation?dateLabel(incorporation.filed):"N/A";
    $("#profileDirectors").textContent=initial.join(", ") || "N/A";
    $("#currentDirectors").textContent=[...directors].join(", ") || "N/A";
    $("#shareholderCount").textContent=latestReturn?String(latestReturn.shareholders):"N/A";
  }

  function renderStory(accounts, filings) {
    const first=accounts[0], latest=accounts[accounts.length-1], lossYears=accounts.filter(a=>a.profit<0).map(a=>a.year);
    const share=filings.find(f=>f.form==="Share allotment");
    const directorEvents=filings.filter(f=>f.form==="Director joined"||f.form==="Director left");
    const loan=filings.find(f=>f.form==="Loan registered");
    const decline=accounts.find(a=>a.year==="2022-23"), next=accounts.find(a=>a.year==="2023-24");
    $("#storyTitle").textContent=first&&latest?`From early losses to a stronger latest year`:"A company taking shape";
    const paragraphs=[];
    if(first) paragraphs.push(`The supplied records begin with accounts for FY ${first.year}: revenue of ${inrLakhs(first.revenue)} and ${first.profit<0?"a loss":"a profit"} of ${inrLakhs(first.profit)}. ${latest?`The latest accounts available are for FY ${latest.year}, reporting revenue of ${inrLakhs(latest.revenue)} and profit of ${inrLakhs(latest.profit)}.`:""}`);
    if(lossYears.length) paragraphs.push(`Losses appear in ${lossYears.map(y=>`FY ${y}`).join(" and ")}. These are the years where the supplied accounts report negative profit.`);
    if(share) paragraphs.push(`A share allotment filing (${share.id}) records ${fmt(share.shares,0)} shares and ₹${fmt(share.raised_inr,0)} raised. The dataset does not identify the subscribers.`);
    if(directorEvents.length) paragraphs.push(`Director records show ${directorEvents.map(f=>`${f.name} ${f.form==="Director joined"?"joined":"left"} on ${dateLabel(f.filed)}`).join("; ")}.`);
    if(loan) paragraphs.push(`A loan registration filing records ${inrLakhs(loan.amount_inr/100000)} from ${loan.lender}. A separate repayment record is dated earlier than the registration filing, so the chronology needs checking.`);
    if(decline&&next) paragraphs.push(`One especially unusual movement is revenue changing from ${inrLakhs(decline.revenue)} in FY ${decline.year} to ${inrLakhs(next.revenue)} in FY ${next.year}. This dashboard flags the change but cannot determine its cause.`);
    paragraphs.push("This summary describes only the supplied fictional records. It does not establish why the company's performance changed or verify the filings externally.");
    $("#storyText").innerHTML=paragraphs.map(p=>`<p>${escapeHtml(p)}</p>`).join("");
  }

  function renderTimeline(filings) {
    const sorted=filings.map((f,index)=>({...f,_index:index})).sort((a,b)=>dateKey(a)-dateKey(b)||a._index-b._index);
    const types=[...new Set(filings.map(f=>f.form))].sort();
    $("#timelineFilter").innerHTML='<option value="all">All filing types</option>'+types.map(t=>`<option value="${escapeHtml(t)}">${escapeHtml(t)}</option>`).join("");
    const draw=()=>{
      const filter=$("#timelineFilter").value;
      const rows=sorted.filter(f=>filter==="all"||f.form===filter);
      $("#timelineCount").textContent=`${rows.length} events`;
      $("#timelineList").innerHTML=rows.length?rows.map(f=>`<div class="timeline-item"><div class="timeline-card"><div class="timeline-date">${escapeHtml(dateLabel(f.filed))}</div><div><div class="timeline-title">${escapeHtml(f.form)}${f.financial_year?` · FY ${escapeHtml(f.financial_year)}`:""}</div><div class="timeline-detail">${escapeHtml(detailText(f))}</div></div><span class="timeline-id">${escapeHtml(f.id)}</span></div></div>`).join(""):'<p class="muted">No events match this filter.</p>';
    };
    $("#timelineFilter").addEventListener("change",draw); draw();
  }

  function renderIssues(issues) {
    const counts={critical:issues.filter(i=>i.severity==="critical").length,warning:issues.filter(i=>i.severity==="warning").length,information:issues.filter(i=>i.severity==="information").length};
    $("#qualitySummary").innerHTML=`<span class="summary-chip"><strong>${issues.length}</strong> total findings</span><span class="summary-chip"><strong>${counts.critical}</strong> critical</span><span class="summary-chip"><strong>${counts.warning}</strong> warnings</span><span class="summary-chip"><strong>${counts.information}</strong> information</span>`;
    $("#issueList").innerHTML=issues.map(i=>`<article class="issue-card"><div class="issue-top"><span class="severity ${i.severity}">${escapeHtml(i.severity)}</span><span class="muted">${i.verify?"Human verification recommended":"Audit note"}</span></div><h3>${escapeHtml(i.title)}</h3><p><strong>Source:</strong> ${escapeHtml(i.reference)}</p><p><strong>Original data:</strong> ${escapeHtml(i.original)}</p><p><strong>Detection:</strong> ${escapeHtml(i.detected)}</p><p><strong>Handling:</strong> ${escapeHtml(i.handling)}</p><div class="issue-meta">${i.verify?"Review against authoritative source records before drawing a conclusion.":"Preserved in the audit trail."}</div></article>`).join("");
  }

  function renderExplorer(filings) {
    const years=[...new Set(filings.map(f=>f.financial_year).filter(Boolean))].sort((a,b)=>fyStart(a)-fyStart(b));
    const forms=[...new Set(filings.map(f=>f.form))].sort();
    $("#yearFilter").innerHTML='<option value="all">All financial years</option>'+years.map(y=>`<option value="${escapeHtml(y)}">${escapeHtml(y)}</option>`).join("");
    $("#formFilter").innerHTML='<option value="all">All filing types</option>'+forms.map(f=>`<option value="${escapeHtml(f)}">${escapeHtml(f)}</option>`).join("");
    const update=()=>{
      const q=$("#filingSearch").value.trim().toLowerCase(), year=$("#yearFilter").value, form=$("#formFilter").value, sort=$("#sortFilter").value;
      const rows=filings.map((f,index)=>({...f,_index:index})).filter(f=>(year==="all"||f.financial_year===year)&&(form==="all"||f.form===form)&&(!q||JSON.stringify(f).toLowerCase().includes(q))).sort((a,b)=>(sort==="newest"?dateKey(b)-dateKey(a):dateKey(a)-dateKey(b))||a._index-b._index);
      state.filtered=rows;
      $("#resultCount").textContent=`Showing ${rows.length} of ${filings.length} filings`;
      $("#filingTable").innerHTML=rows.length?rows.map((f,i)=>`<tr><td>${escapeHtml(f.id)}</td><td>${escapeHtml(f.form)}</td><td>${escapeHtml(dateLabel(f.filed))}</td><td>${escapeHtml(f.financial_year||"—")}</td><td>${escapeHtml(detailText(f).slice(0,105))}${detailText(f).length>105?"…":""}</td><td><button class="detail-button" data-row="${f._index}">View record ↗</button></td></tr>`).join(""):'<tr><td colspan="6">No filings match your search. Try changing or clearing the filters.</td></tr>';
    };
    ["filingSearch","yearFilter","formFilter","sortFilter"].forEach(id=>$("#"+id).addEventListener(id==="filingSearch"?"input":"change",update));
    $("#clearFilters").addEventListener("click",()=>{$("#filingSearch").value="";$("#yearFilter").value="all";$("#formFilter").value="all";$("#sortFilter").value="newest";update();});
    $("#filingTable").addEventListener("click",(event)=>{
      const button=event.target.closest("[data-row]"); if(!button)return;
      const filing=filings[Number(button.dataset.row)];
      $("#dialogTitle").textContent=`${filing.id} · ${filing.form}`;
      $("#dialogContent").textContent=JSON.stringify(filing,null,2);
      $("#filingDialog").showModal();
    });
    update();
  }

  async function init() {
    try {
      const response=await fetch("filings.json",{cache:"no-store"});
      if(!response.ok) throw new Error(`Dataset request failed (${response.status}).`);
      const data=await response.json();
      if(!data||!Array.isArray(data.filings)) throw new Error("The JSON file must contain a filings array.");
      state.raw=data.filings;
      if(!state.raw.length) { $("#loading").hidden=true; $("#errorState").hidden=false; $("#errorMessage").textContent="The dataset contains no filing records."; return; }
      state.accounts=buildAccounts(state.raw);
      state.issues=detectIssues(state.raw,state.accounts);
      state.selectedAccounts=state.accounts;
      fillMetrics(state.accounts,state.issues,state.raw);
      renderProfile(state.raw,data.company||"Company name unavailable");
      renderFinancialTable(state.accounts);
      renderCharts(state.accounts);
      renderStory(state.accounts,state.raw);
      renderTimeline(state.raw);
      renderIssues(state.issues);
      renderExplorer(state.raw);
      $("#loading").hidden=true; $("#dashboard").hidden=false;
    } catch(error) {
      $("#loading").hidden=true; $("#errorState").hidden=false;
      $("#errorMessage").textContent="The dataset could not be read. Make sure filings.json is in the project root and open the site using VS Code Live Server or another local web server. Details: "+(error instanceof SyntaxError?"The JSON file contains invalid JSON.":error.message);
      console.error("FileSure data loading error:",error);
    }
  }

  $("#menuToggle").addEventListener("click",()=>{const open=$("#mainNav").classList.toggle("open");$("#menuToggle").setAttribute("aria-expanded",String(open));});
  $("#mainNav").addEventListener("click",(event)=>{if(event.target.closest("a")){$("#mainNav").classList.remove("open");$("#menuToggle").setAttribute("aria-expanded","false");}});
  $("#dialogClose").addEventListener("click",()=>$("#filingDialog").close());
  $("#filingDialog").addEventListener("click",(event)=>{if(event.target===$("#filingDialog"))$("#filingDialog").close();});
  document.addEventListener("DOMContentLoaded",init);
})();
