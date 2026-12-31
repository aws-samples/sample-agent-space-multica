// Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved.
// SPDX-License-Identifier: MIT-0
import { Fragment as e, useCallback as t, useEffect as n, useLayoutEffect as r, useMemo as i, useRef as a, useState as o, useSyncExternalStore as s } from "react";
import * as c from "@kirocrew/app-sdk";
import { useAppApi as l, useAppInfo as u } from "@kirocrew/app-sdk";
import { Fragment as d, jsx as f, jsxs as p } from "react/jsx-runtime";
// src/styles.css?inline
var m = ".ms-app{--ms-radius:14px;--ms-radius-sm:10px;--ms-text-2:color-mix(in srgb, var(--text) 72%, var(--muted));--ms-shadow:0 1px 2px color-mix(in srgb, var(--text) 7%, transparent), 0 8px 24px -14px color-mix(in srgb, var(--text) 22%, transparent);--ms-shadow-lift:0 2px 4px color-mix(in srgb, var(--text) 9%, transparent), 0 18px 40px -16px color-mix(in srgb, var(--text) 30%, transparent);--ms-ease:cubic-bezier(.2, .8, .2, 1);--tone-run:var(--accent);--tone-run-bg:var(--accent-subtle);--tone-ok:var(--ok);--tone-ok-bg:var(--ok-subtle);--tone-fail:var(--danger);--tone-fail-bg:var(--danger-subtle);--tone-warn:var(--warn);--tone-warn-bg:var(--warn-subtle);--tone-idle:var(--muted);--tone-idle-bg:var(--bg-hover);--tone-off:var(--muted);--tone-off-bg:var(--bg-hover);--lightningcss-light:initial;--lightningcss-dark: ;color-scheme:light dark;min-width:0;height:100%;color:var(--text);background:var(--bg);flex-direction:column;font-size:.875rem;line-height:1.5;display:flex;position:relative;overflow:hidden;container:ms/inline-size}@media (prefers-color-scheme:dark){.ms-app{--lightningcss-light: ;--lightningcss-dark:initial}}.ms-app *,.ms-app :before,.ms-app :after{box-sizing:border-box}.ms-app button,.ms-app input,.ms-app select,.ms-app textarea{font:inherit}.ms-app :focus-visible{outline:2px solid var(--accent);outline-offset:2px}.ms-app code{overflow-wrap:anywhere;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:.76rem}.ms-app [hidden]{display:none!important}.ms-app h1,.ms-app h2,.ms-app h3{color:var(--text-strong)}.ms-nowrap{white-space:nowrap}.ms-sr{clip:rect(0 0 0 0);white-space:nowrap;width:1px;height:1px;position:absolute;overflow:hidden}.ms-muted{color:var(--muted);font-size:.8rem}.ms-eyebrow{color:var(--accent);letter-spacing:.06em;text-transform:uppercase;margin:0;font-size:.72rem;font-weight:700}[data-tone=run]{--tone:var(--tone-run);--tone-bg:var(--tone-run-bg)}[data-tone=ok]{--tone:var(--tone-ok);--tone-bg:var(--tone-ok-bg)}[data-tone=fail]{--tone:var(--tone-fail);--tone-bg:var(--tone-fail-bg)}[data-tone=warn]{--tone:var(--tone-warn);--tone-bg:var(--tone-warn-bg)}[data-tone=idle]{--tone:var(--tone-idle);--tone-bg:var(--tone-idle-bg)}[data-tone=off]{--tone:var(--tone-off);--tone-bg:var(--tone-off-bg)}.ms-dot{background:var(--tone,var(--muted));border-radius:999px;flex:none;width:.5rem;height:.5rem;display:inline-block}.ms-dot--ok{background:var(--ok)}[data-tone=run].ms-status .ms-dot{animation:2.4s ease-in-out infinite ms-breathe}.ms-status{color:var(--tone,var(--muted));background:var(--tone-bg,var(--bg-hover));white-space:nowrap;border-radius:999px;align-items:center;gap:.35rem;padding:.12rem .55rem;font-size:.72rem;font-weight:650;display:inline-flex}.ms-badge{color:var(--tone,var(--info));background:var(--tone-bg,color-mix(in srgb, var(--info) 14%, transparent));letter-spacing:.03em;vertical-align:middle;border-radius:999px;align-items:center;margin-left:.4rem;padding:.05rem .45rem;font-size:.66rem;font-weight:700;display:inline-flex}.ms-count{min-width:1.35rem;height:1.35rem;color:var(--accent-fg,var(--bg));background:var(--warn);font-variant-numeric:tabular-nums;vertical-align:middle;border-radius:999px;place-items:center;margin-left:.45rem;padding:0 .35rem;font-size:.7rem;font-weight:750;display:inline-grid}.ms-avatar{width:1.7rem;height:1.7rem;color:var(--accent);background:var(--accent-subtle);border-radius:999px;flex:none;place-items:center;font-size:.76rem;font-weight:750;display:inline-grid}.ms-avatar--sm{width:1.3rem;height:1.3rem;font-size:.64rem}.ms-topbar{border-bottom:1px solid var(--border);background:var(--bg-elevated);flex-wrap:wrap;align-items:center;gap:.6rem 1.1rem;padding:.7rem 1.5rem;display:flex}.ms-brand{align-items:center;gap:.65rem;display:flex}.ms-brand strong{white-space:nowrap;color:var(--text-strong);font-size:.95rem;display:block}.ms-brand small{color:var(--muted);font-size:.74rem}.ms-brand__mark{background:conic-gradient(from 210deg, var(--accent), var(--info), var(--ok), var(--accent));width:1.9rem;height:1.9rem;box-shadow:inset 0 0 0 3px color-mix(in srgb, var(--bg-elevated) 70%, transparent);border-radius:9px}.ms-tabs{border:1px solid var(--border);background:var(--bg);border-radius:11px;gap:.2rem;padding:.2rem;display:inline-flex}.ms-tab{min-height:2rem;color:var(--ms-text-2);cursor:pointer;background:0 0;border:0;border-radius:8px;align-items:center;padding:.3rem .9rem;font-weight:600;transition:background .15s,color .15s;display:inline-flex}.ms-tab:hover{color:var(--text-strong);background:var(--bg-hover)}.ms-tab[aria-current=page]{color:var(--text-strong);background:var(--card);box-shadow:var(--ms-shadow)}.ms-topbar__end{flex-wrap:wrap;align-items:center;gap:.6rem;margin-left:auto;display:flex}.ms-pill{border:1px solid var(--border);min-height:2.2rem;color:var(--text-strong);background:var(--card);cursor:pointer;border-radius:999px;align-items:center;gap:.5rem;padding:.3rem .55rem .3rem .8rem;font-size:.8rem;font-weight:600;transition:border-color .15s,background .15s;display:inline-flex}.ms-pill:hover{border-color:var(--border-strong);background:var(--bg-hover)}.ms-pill .ms-dot{background:var(--muted)}.ms-pill[data-status=connected] .ms-dot{background:var(--ok);box-shadow:0 0 0 3px var(--ok-subtle)}.ms-pill[data-status=not_available]{border-color:color-mix(in srgb, var(--warn) 55%, var(--border))}.ms-pill[data-status=not_available] .ms-dot{background:var(--warn);box-shadow:0 0 0 3px var(--warn-subtle)}.ms-pill__chev{color:var(--muted);font-size:1rem;line-height:1}.ms-pill{min-width:0;max-width:100%}.ms-pill>span:not(.ms-dot):not(.ms-pill__chev){text-overflow:ellipsis;white-space:nowrap;min-width:0;overflow:hidden}.ms-body{flex:1;min-height:0;display:flex;position:relative}.ms-main{flex:1;min-width:0;padding:1.2rem 1.5rem 4rem;overflow-y:auto}.ms-loading{text-align:center;padding:3rem 0}.ms-button{border:1px solid var(--border-strong);min-height:2.2rem;color:var(--text);background:var(--card);cursor:pointer;border-radius:10px;justify-content:center;align-items:center;gap:.35rem;padding:.45rem .95rem;font-weight:600;text-decoration:none;transition:background .15s,border-color .15s,transform .15s;display:inline-flex}.ms-button:hover:not(:disabled){background:var(--bg-hover)}.ms-button:active:not(:disabled){transform:translateY(1px)}.ms-button:disabled{opacity:.5;cursor:not-allowed}.ms-button--primary{color:var(--accent-fg,var(--bg));background:var(--accent);box-shadow:0 6px 18px -10px var(--accent);border-color:#0000}.ms-button--primary:hover:not(:disabled){background:var(--accent-hover)}.ms-button--large{border-radius:12px;min-height:2.75rem;padding:.65rem 1.3rem;font-size:.98rem}.ms-button--small{border-radius:8px;min-height:1.9rem;padding:.25rem .7rem;font-size:.76rem}.ms-button--danger{border-color:var(--danger);color:var(--danger);background:var(--card)}.ms-button--danger:hover:not(:disabled){background:var(--danger-subtle)}.ms-icon-button{width:2rem;height:2rem;color:var(--muted);cursor:pointer;background:0 0;border:0;border-radius:999px;flex:none;place-items:center;padding:0;display:grid}.ms-icon-button:hover{color:var(--text);background:var(--bg-hover)}.ms-icon-button svg{fill:none;stroke:currentColor;stroke-width:1.8px;stroke-linecap:round;width:.9rem;height:.9rem}.ms-link{color:var(--accent);cursor:pointer;background:0 0;border:0;padding:.15rem 0;font-size:.8rem;font-weight:600;text-decoration:none}.ms-link:hover:not(:disabled){text-decoration:underline}.ms-link:disabled{opacity:.5;cursor:not-allowed}.ms-actions{flex-wrap:wrap;gap:.5rem;margin-top:.75rem;display:flex}.ms-chip-button{border:1px solid var(--border);color:var(--ms-text-2);background:var(--card);cursor:pointer;border-radius:999px;align-items:center;gap:.3rem;padding:.12rem .5rem;font-size:.7rem;font-weight:600;transition:color .15s,border-color .15s;display:inline-flex}.ms-chip-button:hover{color:var(--accent);border-color:var(--accent)}.ms-chip-button[data-done=true]{color:var(--ok);border-color:var(--ok)}.ms-callout{border:1px solid var(--border);border-left:3px solid var(--info);border-radius:var(--ms-radius-sm);background:var(--bg-elevated);margin:.6rem 0;padding:.6rem .75rem;font-size:.8rem}.ms-callout p{margin:0}.ms-callout--warn{border-left-color:var(--warn);background:var(--warn-subtle)}.ms-callout--fail{border-left-color:var(--danger);background:var(--danger-subtle)}.ms-toasts{z-index:60;pointer-events:none;gap:.5rem;width:min(24rem,100% - 2.5rem);display:grid;position:absolute;bottom:1.25rem;right:1.25rem}.ms-toast{border:1px solid var(--border);border-left:3px solid var(--tone);background:var(--bg-elevated);color:var(--text);box-shadow:var(--ms-shadow-lift);animation:ms-rise .32s var(--ms-ease);pointer-events:auto;border-radius:12px;align-items:center;gap:.6rem;padding:.75rem .95rem;font-size:.82rem;display:flex}.ms-needs{border:1px solid color-mix(in srgb, var(--warn) 40%, var(--border));border-radius:var(--ms-radius);background:linear-gradient(180deg, var(--warn-subtle), var(--card) 75%);box-shadow:var(--ms-shadow);margin:0 0 1.2rem;padding:.9rem 1rem 1rem}.ms-needs[data-empty=true]{border-color:var(--border);background:var(--card);box-shadow:none;padding:.75rem 1rem}.ms-needs__head{flex-wrap:wrap;justify-content:space-between;align-items:baseline;gap:.3rem 1rem;display:flex}.ms-needs__head h2{margin:0;font-size:1rem}.ms-needs__head p{margin:0}.ms-needs__empty{color:var(--text-strong);flex-wrap:wrap;align-items:center;gap:.5rem .7rem;margin:.45rem 0 0;font-weight:600;display:flex}.ms-needs__list{gap:.45rem;margin:.7rem 0 0;padding:0;list-style:none;display:grid}.ms-needs__list li{border:1px solid var(--border);border-left:3px solid var(--tone);background:var(--card);animation:ms-rise .3s var(--ms-ease) both;border-radius:10px;grid-template-columns:auto minmax(0,1fr) auto;align-items:center;gap:.3rem .75rem;padding:.65rem .8rem;display:grid}.ms-needs__text{gap:.1rem;min-width:0;display:grid}.ms-needs__text strong{color:var(--text-strong);overflow-wrap:anywhere;font-size:.88rem}.ms-needs__text span{color:var(--ms-text-2);font-size:.8rem}.ms-needs__actions{flex-wrap:wrap;justify-content:flex-end;gap:.4rem;display:flex}.ms-needs__actions .ms-button{min-height:2rem;padding:.3rem .85rem;font-size:.8rem}.ms-needs__more>summary{width:-moz-fit-content;width:fit-content;color:var(--muted);cursor:pointer;margin:.55rem 0 0;padding:.3rem 0;font-size:.8rem;font-weight:600}.ms-columns{grid-auto-columns:minmax(10.5rem,1fr);grid-auto-flow:column;gap:1.6rem;padding:.15rem .1rem 1rem;display:grid;overflow-x:auto}.ms-column{flex-direction:column;gap:.6rem;min-width:0;display:flex}.ms-column__head{border:1px solid var(--border);background:var(--card);box-shadow:var(--ms-shadow);border-radius:12px;grid-template-columns:auto minmax(0,1fr) auto;align-items:center;gap:.55rem;padding:.55rem .7rem;display:grid;position:relative}.ms-column__n{width:1.45rem;height:1.45rem;color:var(--accent);background:var(--accent-subtle);border-radius:999px;place-items:center;font-size:.7rem;font-weight:750;display:inline-grid}.ms-column__name{color:var(--text-strong);font-size:.84rem;line-height:1.3}.ms-column__count{min-width:1.6rem;color:var(--text-strong);background:var(--bg-hover);text-align:center;font-variant-numeric:tabular-nums;border-radius:999px;padding:.05rem .45rem;font-size:.76rem;font-weight:700}.ms-column[data-empty=true] .ms-column__count{color:var(--muted)}.ms-column[data-stage=needs_confirm]:not([data-empty=true]) .ms-column__head{border-color:color-mix(in srgb, var(--warn) 55%, var(--border))}.ms-column+.ms-column .ms-column__head:before{content:\"\";background:var(--border-strong);border-radius:2px;width:calc(1.6rem - 8px);height:2px;position:absolute;top:50%;right:calc(100% + 3px)}.ms-column+.ms-column .ms-column__head:after{content:\"\";border-top:5px solid #0000;border-bottom:5px solid #0000;border-left:6px solid var(--border-strong);position:absolute;top:calc(50% - 5px);right:calc(100% + 2px);transform:translateY(1px)}.ms-column[data-flowing=true] .ms-column__head:before{background:repeating-linear-gradient(90deg, var(--accent) 0 5px, transparent 5px 9px);background-size:18px 2px;animation:1.1s linear infinite ms-flow-x}.ms-column[data-flowing=true] .ms-column__head:after{border-left-color:var(--accent)}.ms-column__body{background:color-mix(in srgb, var(--bg-hover) 45%, transparent);border-radius:12px;align-content:start;gap:.55rem;min-height:4.5rem;padding:.45rem;display:grid}.ms-column__empty{color:var(--muted);text-align:center;margin:0;padding:1rem .5rem;font-size:.76rem}.ms-tcard{border:1px solid var(--border);border-left:3px solid var(--tone);min-width:0;color:var(--card-fg);background:var(--card);box-shadow:var(--ms-shadow);transition:box-shadow .16s, border-color .16s, transform .16s var(--ms-ease);animation:ms-rise .3s var(--ms-ease) both;border-radius:12px;display:grid}.ms-tcard:hover{box-shadow:var(--ms-shadow-lift);transform:translateY(-1px)}.ms-tcard[data-selected=true]{border-color:var(--accent);border-left-color:var(--tone);box-shadow:0 0 0 3px var(--accent-subtle), var(--ms-shadow-lift)}.ms-tcard[data-moved=true]{animation:ms-arrive .9s var(--ms-ease)}.ms-tcard__main{width:100%;color:inherit;text-align:left;cursor:pointer;background:0 0;border:0;border-radius:12px 12px 0 0;gap:.4rem;padding:.7rem .75rem .5rem;display:grid}.ms-tcard__top{flex-wrap:wrap;justify-content:space-between;align-items:center;gap:.3rem .4rem;min-width:0;display:flex}.ms-tcard__head{grid-template-columns:minmax(0,1fr) auto;align-items:baseline;gap:.5rem;display:grid}.ms-tcard__id{color:var(--muted);white-space:nowrap;flex:none;font-size:.68rem}.ms-tcard__title{color:var(--text-strong);-webkit-line-clamp:2;-webkit-box-orient:vertical;font-size:.88rem;line-height:1.35;display:-webkit-box;overflow:hidden}.ms-tcard__meta{color:var(--muted);flex-wrap:wrap;align-items:center;gap:.3rem;font-size:.72rem;display:flex}.ms-tcard__agent{color:var(--ms-text-2);font-weight:600}.ms-tcard__foot{border-top:1px dashed var(--border);flex-wrap:wrap;justify-content:space-between;align-items:center;gap:.4rem .5rem;padding:.45rem .75rem .6rem;display:flex}.ms-tcard__foot .ms-button{white-space:nowrap;flex:none;margin-left:auto}.ms-tcard__next{min-width:0;color:var(--ms-text-2);flex:8rem;font-size:.72rem;line-height:1.35}.ms-off{text-align:center;max-width:56rem;margin:2.5rem auto 0}.ms-off h1{letter-spacing:-.02em;margin:0 0 .6rem;font-size:clamp(1.7rem,4vw,2.4rem)}.ms-off__body{max-width:38rem;color:var(--ms-text-2);margin:0 auto 1.8rem;font-size:1rem}.ms-paths{text-align:left;grid-template-columns:repeat(auto-fit,minmax(min(100%,17rem),1fr));gap:1rem;display:grid}.ms-path{border:1px solid var(--border);border-radius:var(--ms-radius);background:var(--card);box-shadow:var(--ms-shadow);align-content:start;gap:.5rem;padding:1.2rem 1.25rem 1.3rem;display:grid}.ms-path[data-primary=true]{border-color:color-mix(in srgb, var(--accent) 50%, var(--border));box-shadow:0 0 0 3px var(--accent-subtle), var(--ms-shadow)}.ms-path h2{margin:0;font-size:1.02rem}.ms-path p{color:var(--ms-text-2);margin:0 0 .4rem}.ms-path .ms-button{justify-self:start}.ms-start{grid-template-columns:minmax(0,1.5fr) minmax(16rem,1fr);align-items:start;gap:1.1rem;display:grid}.ms-start__main{margin:0;padding:1.5rem 1.6rem}.ms-setup{margin:0 0 1rem;padding:1.1rem 1.3rem}.ms-start>.ms-setup{margin:0}.ms-setup__list{gap:.15rem;margin:.4rem 0 0;padding:0;list-style:none;display:grid}.ms-setup__list li{border-radius:var(--ms-radius-sm);grid-template-columns:auto minmax(0,1fr) auto;align-items:center;gap:.75rem;padding:.55rem .6rem;display:grid}.ms-setup__list li[data-state=now]{background:var(--accent-subtle)}.ms-setup__n{border:2px solid var(--border-strong);width:1.5rem;height:1.5rem;color:var(--muted);border-radius:999px;place-items:center;font-size:.7rem;font-weight:750;display:grid}.ms-setup__list li[data-state=done] .ms-setup__n{border-color:var(--ok);background:var(--ok);color:var(--card)}.ms-setup__list li[data-state=now] .ms-setup__n{border-color:var(--accent);color:var(--accent)}.ms-setup__text strong{color:var(--text-strong);font-size:.88rem;display:block}.ms-setup__list li[data-state=later] .ms-setup__text strong{color:var(--ms-text-2)}.ms-setup__text small{color:var(--ms-text-2);font-size:.76rem;display:block}.ms-empty{justify-items:start;gap:.5rem;padding:.3rem 0;display:grid}.ms-empty p{color:var(--ms-text-2);margin:0;font-size:.82rem}@container ms (width<=480px){.ms-setup__list li{grid-template-columns:auto minmax(0,1fr)}.ms-setup__list li>.ms-button{grid-column:2;justify-self:start}}.ms-start__main h2{font-size:1.3rem}.ms-start__body{max-width:40rem;color:var(--ms-text-2);margin:.3rem 0 0}.ms-example{border:1px dashed var(--border-strong);border-radius:var(--ms-radius-sm);color:var(--text-strong);background:var(--bg);margin:.9rem 0 0;padding:.6rem .8rem}.ms-card{border:1px solid var(--border);border-radius:var(--ms-radius);background:var(--card);color:var(--card-fg);box-shadow:var(--ms-shadow);margin:0 0 1rem;padding:1.1rem 1.2rem}.ms-card h2{margin:0 0 .2rem;font-size:1.1rem}.ms-card__title{margin:0 0 .55rem;font-size:.92rem}.ms-agent-list{gap:.1rem;margin:0 0 .4rem;padding:0;list-style:none;display:grid}.ms-agent-list li{border-bottom:1px solid color-mix(in srgb, var(--border) 60%, transparent);grid-template-columns:auto minmax(0,1fr) auto;align-items:center;gap:.65rem;padding:.5rem 0;display:grid}.ms-agent-list li:last-child{border-bottom:0}.ms-agent-list strong{color:var(--text-strong);font-size:.86rem;display:block}.ms-agent-list small{color:var(--muted);font-size:.74rem;display:block}.ms-kind{background:var(--bg-hover);width:1.7rem;height:1.7rem;box-shadow:inset 0 0 0 1px var(--border);border-radius:8px}.ms-kind[data-kind=ec2_runner]{background:var(--accent-subtle)}.ms-kind[data-kind=agentcore]{background:color-mix(in srgb, var(--info) 16%, transparent)}.ms-kind[data-kind=personal_device]{background:var(--ok-subtle)}.ms-agents-view{max-width:72rem}.ms-section-head{flex-wrap:wrap;justify-content:space-between;align-items:flex-start;gap:.6rem 1rem;margin-bottom:1rem;display:flex}.ms-section-head h2{margin:0 0 .2rem;font-size:1.2rem}.ms-section-head p{max-width:44rem;margin:0}.ms-agents-cols{grid-template-columns:minmax(0,1fr) minmax(17rem,22rem);align-items:start;gap:1rem;display:grid}.ms-agents-cols .ms-card{margin:0}.ms-agents-side{gap:1rem;display:grid}.ms-agents__group+.ms-agents__group,.ms-agents__group+.ms-agents__empty,.ms-agents__empty+.ms-agents__group{margin-top:1rem}.ms-agents__title{margin:0 0 .3rem;font-size:.92rem}.ms-agents__title .ms-count{color:var(--muted);background:var(--bg-hover)}.ms-agents__empty{color:var(--muted);margin:0;font-size:.8rem}.ms-agents__note{margin:0 0 .3rem;font-size:.76rem}.ms-agent{grid-template-columns:auto minmax(0,1fr) auto!important}.ms-agent__body small{color:var(--muted)}.ms-app .ms-agent__recent{text-align:left;width:-moz-fit-content;width:fit-content;margin-top:.1rem;font-size:.72rem;font-weight:400;display:block;color:var(--muted)!important}.ms-agent__end{justify-items:end;gap:.3rem;display:grid}.ms-agent__actions{flex-wrap:wrap;justify-content:flex-end;align-items:center;gap:.25rem .7rem;font-size:.76rem;display:flex}.ms-agent-list li[data-online=false]{opacity:.62}.ms-agents__offline>summary,.ms-agents__naming>summary{width:-moz-fit-content;width:fit-content;color:var(--muted);cursor:pointer;padding:.3rem 0;font-size:.78rem}.ms-agents__naming{margin:.35rem 0 0}.ms-agents__naming p{color:var(--muted);margin:.2rem 0 0;font-size:.76rem}.ms-info{width:1.05rem;height:1.05rem;color:var(--muted);cursor:pointer;background:0 0;border:0;border-radius:999px;place-items:center;margin:0 0 0 .1rem;padding:0;font-size:.8rem;line-height:1;display:inline-grid}.ms-info:hover{color:var(--text-strong)}.ms-kind{color:var(--ms-text-2);letter-spacing:.02em;place-items:center;font-size:.56rem;font-weight:750;display:inline-grid}.ms-rtchip{min-width:0;color:var(--ms-text-2);align-items:center;gap:.3rem;display:inline-flex}.ms-rtchip .ms-kind{border-radius:5px;width:auto;min-width:1.5rem;height:auto;padding:.05rem .25rem;font-size:.55rem;line-height:1.3}.ms-agent__why,.ms-agent-option__text .ms-agent__why{font-size:.72rem;color:var(--text)!important}@container ms (width<=820px){.ms-agents-cols{grid-template-columns:minmax(0,1fr)}}@container ms (width<=640px){.ms-agent{grid-template-columns:auto minmax(0,1fr)!important}.ms-agent__end{flex-wrap:wrap;grid-column:2;justify-content:flex-start;align-items:center;gap:.4rem .8rem;display:flex}.ms-agent__actions{justify-content:flex-start}}.ms-how{gap:.6rem;margin:0;padding:0;list-style:none;display:grid}.ms-how li{border:1px solid var(--border);border-radius:var(--ms-radius-sm);background:var(--bg);gap:.3rem;padding:.75rem .85rem;display:grid}.ms-how li[data-soon=true]{opacity:.75}.ms-how strong{color:var(--text-strong)}.ms-how p{color:var(--muted);margin:0;font-size:.78rem}.ms-how .ms-button{justify-self:start}.ms-id{flex-wrap:wrap;align-items:center;gap:.4rem;display:inline-flex}.ms-steps{gap:.9rem;display:grid}.ms-steps>.ms-muted{margin:0}.ms-step{border:1px solid var(--border);border-radius:var(--ms-radius-sm);background:var(--bg);gap:.6rem;margin:0;padding:.95rem 1rem 1rem;display:grid}.ms-step legend{color:var(--text-strong);align-items:center;gap:.5rem;padding:0 .3rem;font-weight:650;display:flex}.ms-step__n{width:1.45rem;height:1.45rem;color:var(--accent);background:var(--accent-subtle);border-radius:999px;place-items:center;font-size:.74rem;font-weight:700;display:inline-grid}.ms-step>.ms-link{justify-self:start}.ms-form{gap:.8rem;display:grid}.ms-step label,.ms-form>label{color:var(--ms-text-2);gap:.3rem;font-size:.78rem;font-weight:600;display:grid}.ms-step label small,.ms-form label small{color:var(--muted);font-size:.72rem;font-weight:400}.ms-form label small[data-warn=true]{color:var(--warn);font-weight:600}.ms-app input:not([type=radio]),.ms-app select,.ms-app textarea{border:1px solid var(--border-strong);width:100%;min-width:0;color:var(--text);background:var(--bg);border-radius:9px;padding:.55rem .7rem;font-weight:400;transition:border-color .15s,box-shadow .15s}.ms-app input:not([type=radio]):focus,.ms-app select:focus,.ms-app textarea:focus{border-color:var(--accent);box-shadow:0 0 0 3px var(--accent-subtle);outline:none}.ms-choice{grid-template-columns:repeat(auto-fit,minmax(min(100%,14rem),1fr));gap:.5rem;display:grid}.ms-choice label{border:1px solid var(--border);border-radius:var(--ms-radius-sm);background:var(--card);cursor:pointer;align-items:start;gap:.55rem;padding:.65rem .75rem;transition:border-color .15s,background .15s;display:flex}.ms-choice label[data-checked=true]{border-color:var(--accent);background:var(--accent-subtle)}.ms-choice strong{color:var(--text-strong);font-size:.82rem;display:block}.ms-choice small{color:var(--muted);font-weight:400}.ms-choice input,.ms-agent-option input{accent-color:var(--accent);margin-top:.2rem}.ms-more summary{color:var(--ms-text-2);cursor:pointer;font-size:.78rem}.ms-more[open]{gap:.4rem;display:grid}.ms-login-wait{color:var(--text-strong);align-items:center;gap:.5rem;margin:0;font-weight:600;display:flex}.ms-current .ms-facts{margin-top:.3rem}.ms-danger-zone{border:1px solid color-mix(in srgb, var(--danger) 35%, var(--border));border-radius:var(--ms-radius-sm);background:var(--danger-subtle);flex-wrap:wrap;justify-content:space-between;align-items:center;gap:.75rem;margin-top:1.2rem;padding:.85rem 1rem;display:flex}.ms-danger-zone strong{color:var(--text-strong)}.ms-danger-zone p{margin:.15rem 0 0}.ms-agents-pick{border:0;gap:.55rem;margin:0;padding:0;display:grid}.ms-agents-pick legend{color:var(--ms-text-2);margin-bottom:.3rem;font-size:.78rem;font-weight:600}.ms-agents-pick__group{gap:.4rem;display:grid}.ms-agent-option{border:1px solid var(--border);border-radius:var(--ms-radius-sm);background:var(--card);cursor:pointer;grid-template-columns:auto auto minmax(0,1fr) auto;align-items:center;gap:.6rem;padding:.55rem .7rem;transition:border-color .15s,background .15s;display:grid}.ms-agent-option[data-checked=true]{border-color:var(--accent);background:var(--accent-subtle)}.ms-agent-option__text strong{color:var(--text-strong);font-size:.84rem;display:block}.ms-agent-option__text small{color:var(--muted);font-size:.72rem;display:block}.ms-preview-box{border:1px solid var(--border);border-radius:var(--ms-radius-sm);background:var(--bg);padding:.7rem .85rem}.ms-preview-box p{margin:0}.ms-preview-box p+p{color:var(--text-strong);margin-top:.2rem}.ms-drawer{z-index:30;border-left:1px solid var(--border-strong);background:var(--bg-elevated);width:min(50rem,100% - 3rem);box-shadow:-24px 0 48px -28px color-mix(in srgb, var(--text) 45%, transparent);animation:ms-slide .24s var(--ms-ease);grid-template-rows:auto minmax(0,1fr);display:grid;position:absolute;top:0;bottom:0;right:0;container:drawer/inline-size}.ms-drawer:focus,.ms-drawer:focus-visible{outline:none}.ms-drawer[data-full=true]{width:100%;box-shadow:none;border-left:0;left:0}.ms-drawer__head{border-bottom:1px solid var(--border);align-items:center;gap:.75rem;padding:.95rem 1.1rem .85rem 1.3rem;display:flex}.ms-drawer__title{flex:1;min-width:0}.ms-drawer__head h2{overflow-wrap:anywhere;margin:.1rem 0 0;font-size:1.12rem}.ms-drawer__body{overscroll-behavior:contain;min-height:0;padding:1rem 1.3rem 2rem;overflow-y:auto}.ms-detail__meta{color:var(--muted);flex-wrap:wrap;align-items:center;gap:.4rem;margin:0 0 .7rem;font-size:.8rem;display:flex}.ms-detail__meta span:nth-child(2){color:var(--text-strong);font-weight:650}.ms-detail__actions{z-index:4;border-top:1px solid var(--border);background:color-mix(in srgb, var(--bg-elevated) 94%, transparent);-webkit-backdrop-filter:blur(6px);backdrop-filter:blur(6px);flex-wrap:wrap;align-items:center;gap:.5rem;margin:1rem -1.3rem -2rem;padding:.8rem 1.3rem 1rem;display:flex;position:sticky;bottom:-2rem}.ms-detail__hint{flex-basis:100%}.ms-detail__hint[data-tone=warn]{color:var(--warn);font-size:.8rem;font-weight:600}.ms-launch__missing{margin:.1rem 0 0}.ms-later{text-align:inherit;margin:.9rem 0 0}.ms-paths--one{grid-template-columns:minmax(0,32rem);justify-content:center}.ms-state{border:1px solid color-mix(in srgb, var(--tone) 35%, var(--border));border-radius:var(--ms-radius-sm);background:color-mix(in srgb, var(--tone-bg) 70%, var(--card));gap:.5rem;padding:.75rem .9rem;display:grid}.ms-state .ms-status{justify-self:start;font-size:.8rem}.ms-state dl{grid-template-columns:max-content minmax(0,1fr);gap:.3rem .9rem;margin:0;display:grid}.ms-state dl div{display:contents}.ms-state dt{color:var(--tone);font-size:.74rem;font-weight:750}.ms-state dd{color:var(--text-strong);margin:0;font-size:.85rem}.ms-state .ms-state__feedback{color:var(--text-strong);overflow-wrap:anywhere;margin:0;font-size:.85rem}.ms-state .ms-state__feedback[data-state=loading],.ms-state .ms-state__feedback[data-state=unavailable]{color:var(--muted)}.ms-state details.ms-state__feedback>summary{cursor:pointer}.ms-result{border:1px solid var(--border);border-radius:var(--ms-radius-sm);background:var(--card);gap:.35rem;margin:1.2rem 0 0;padding:.9rem 1rem;display:grid}.ms-result__title{margin:0 0 .1rem;font-size:.95rem}.ms-result__label{color:var(--muted);letter-spacing:.05em;text-transform:uppercase;margin:.45rem 0 0;font-size:.68rem;font-weight:700}.ms-result__text{color:var(--text);white-space:pre-wrap;overflow-wrap:anywhere;font-size:.84rem;line-height:1.6}.ms-result__text[data-open=false]{-webkit-line-clamp:5;-webkit-box-orient:vertical;display:-webkit-box;overflow:hidden}.ms-result>.ms-link{justify-self:start}.ms-artifacts{gap:.35rem;margin:0;padding:0;list-style:none;display:grid}.ms-artifacts li{flex-wrap:wrap;align-items:center;gap:.45rem;display:flex}.ms-artifacts__kind{min-width:5.5rem;color:var(--muted);font-size:.74rem;font-weight:650}.ms-files{gap:.5rem;margin:0;padding:0;list-style:none;display:grid}.ms-file{border:1px solid var(--border);border-left:3px solid var(--border-strong);background:var(--card);border-radius:10px;gap:.375rem;padding:.625rem .75rem;display:grid}.ms-file[data-state=downloaded]{border-left-color:var(--ok)}.ms-file[data-state=rejected]{border-left-color:var(--danger)}.ms-file[data-state=pending]{border-left-color:var(--accent);border-style:dashed dashed dashed solid}.ms-file__head{flex-wrap:wrap;justify-content:space-between;align-items:center;gap:.5rem;display:flex}.ms-file__name{overflow-wrap:anywhere;min-width:0;color:var(--text-strong);font-size:.8125rem;font-family:var(--font-mono,ui-monospace, monospace)}.ms-file__meta{color:var(--muted);font-variant-numeric:tabular-nums;flex-wrap:wrap;align-items:center;gap:.25rem 1rem;font-size:.75rem;display:flex}.ms-file__why{color:var(--text);margin:0;font-size:.75rem}.ms-file[data-state=rejected] .ms-file__why{color:var(--danger)}.ms-file .ms-actions{margin:0}.ms-sent>div+div{margin-top:.5rem}.ms-attach{border:0;gap:.45rem;min-width:0;margin:0;padding:0;display:grid}.ms-attach legend{margin-bottom:.3rem;padding:0}.ms-attach__zone{border:1px dashed var(--border-strong);border-radius:var(--ms-radius-sm);background:var(--bg);flex-wrap:wrap;align-items:center;gap:.5rem;padding:.6rem .75rem;display:flex}.ms-attach[data-over] .ms-attach__zone{border-color:var(--accent);background:var(--bg-elevated)}.ms-attach__when{margin:0;font-size:.75rem}.ms-file__image{border:1px solid var(--border);background:var(--bg-elevated);border-radius:8px;max-width:100%;max-height:16rem;display:block}.ms-file__text{border:1px solid var(--border);background:var(--bg-elevated);max-height:16rem;color:var(--text);font:.75rem/1.5 var(--font-mono,ui-monospace, monospace);white-space:pre-wrap;overflow-wrap:anywhere;border-radius:8px;margin:0;padding:.5rem .625rem;overflow:auto}.ms-fact__note{color:var(--warn);margin-top:.125rem;font-size:.72rem;display:block}.ms-inline-edit{flex-wrap:wrap;align-items:center;gap:.4rem;display:flex}.ms-inline-edit input{flex:14rem;min-width:0}.ms-inline-edit small{color:var(--muted);flex-basis:100%;font-size:.72rem}.ms-inline-edit .ms-fact__note{color:var(--warn)}.ms-weburl-note{color:var(--warn);flex-basis:100%;font-size:.75rem}.ms-artifacts .ms-badge{margin-left:0}.ms-result__failure p{margin:0 0 .3rem}.ms-result__failure strong{color:var(--text-strong);margin-right:.45rem}.ms-result__raw{color:var(--muted);font-size:.72rem}.ms-raw{margin-top:.5rem}.ms-raw summary{color:var(--ms-text-2);cursor:pointer;font-size:.78rem;font-weight:600}.ms-raw .ms-muted{margin:.5rem 0 0}.ms-facts{gap:.1rem;margin:.4rem 0 0;display:grid}.ms-fact{border-bottom:1px solid color-mix(in srgb, var(--border) 60%, transparent);grid-template-columns:8rem minmax(0,1fr);gap:.6rem;padding:.32rem 0;display:grid}.ms-fact dt{color:var(--muted);font-size:.74rem}.ms-fact dd{overflow-wrap:anywhere;flex-wrap:wrap;align-items:center;gap:.4rem;min-width:0;margin:0;font-size:.8rem;display:flex}.ms-dialog{z-index:50;background:color-mix(in srgb, var(--bg) 55%, transparent);-webkit-backdrop-filter:blur(2px);backdrop-filter:blur(2px);place-items:center;padding:1.5rem;animation:.16s ease-out ms-fade;display:grid;position:absolute;inset:0}.ms-dialog__box{border:1px solid var(--border-strong);border-radius:var(--ms-radius);background:var(--bg-elevated);width:min(28rem,100%);box-shadow:var(--ms-shadow-lift);animation:ms-pop .18s var(--ms-ease);padding:1.2rem 1.3rem}.ms-dialog__box h2{margin:0 0 .5rem;font-size:1.05rem}.ms-dialog__box p{color:var(--ms-text-2);margin:0}.ms-dialog__box.ms-feedback{gap:.7rem;width:min(34rem,100%);display:grid}.ms-feedback__field{gap:.3rem;display:grid}.ms-feedback__field textarea{resize:vertical;min-height:7rem}.ms-feedback__field small[data-warn]{color:var(--ms-warn,var(--text))}.ms-feedback__list{color:var(--ms-text-2);gap:.2rem;margin:0;padding-left:1.1rem;display:grid}@keyframes ms-breathe{0%,to{opacity:1}50%{opacity:.35}}@keyframes ms-dash{to{stroke-dashoffset:-8px}}@keyframes ms-flow-x{to{background-position:22px 0}}@keyframes ms-flow-y{to{background-position:0 22px}}@keyframes ms-ring{0%{box-shadow:inset 0 0 0 3px var(--card), 0 0 0 0 color-mix(in srgb, var(--accent) 45%, transparent)}70%{box-shadow:inset 0 0 0 3px var(--card), 0 0 0 7px transparent}to{box-shadow:inset 0 0 0 3px var(--card), 0 0 0 0 transparent}}@keyframes ms-arrive{0%{opacity:.2;transform:translate(-22px)}45%{opacity:1;box-shadow:0 0 0 4px var(--tone-bg), var(--ms-shadow-lift);transform:none}to{box-shadow:var(--ms-shadow)}}@keyframes ms-rise{0%{opacity:0;transform:translateY(6px)}to{opacity:1;transform:none}}@keyframes ms-pop{0%{opacity:0;transform:scale(.97)}to{opacity:1;transform:none}}@keyframes ms-fade{0%{opacity:0}to{opacity:1}}@keyframes ms-slide{0%{opacity:0;transform:translate(24px)}to{opacity:1;transform:none}}@container ms (width<=980px){.ms-start{grid-template-columns:minmax(0,1fr)}.ms-drawer{width:100%}}@container ms (width<=760px){.ms-topbar,.ms-main,.ms-syncbar{padding-left:1rem;padding-right:1rem}.ms-brand small{display:none}.ms-topbar__end{width:100%;margin-left:0}.ms-topbar__end .ms-button{margin-left:auto}.ms-columns{grid-template-columns:minmax(0,1fr);grid-auto-columns:auto;grid-auto-flow:row;gap:1.4rem;overflow:visible}.ms-column+.ms-column .ms-column__head:before{width:2px;height:calc(1.4rem - 8px);inset:auto auto calc(100% + 3px) 1.35rem}.ms-column+.ms-column .ms-column__head:after{border:0;border-left:5px solid #0000;border-right:5px solid #0000;border-top:6px solid var(--border-strong);inset:auto auto calc(100% + 2px) calc(1.35rem - 4px);transform:none}.ms-column[data-flowing=true] .ms-column__head:before{background:repeating-linear-gradient(180deg, var(--accent) 0 5px, transparent 5px 9px);background-size:2px 18px;animation-name:ms-flow-y}.ms-column[data-flowing=true] .ms-column__head:after{border-top-color:var(--accent);border-left-color:#0000}.ms-column[data-empty=true] .ms-column__body{display:none}.ms-needs__list li{grid-template-columns:auto minmax(0,1fr)}.ms-needs__actions{grid-column:2;justify-content:flex-start}.ms-fact{grid-template-columns:minmax(0,1fr);gap:.1rem}}@media (prefers-reduced-motion:reduce){.ms-app *,.ms-app :before,.ms-app :after{transition:none!important;animation:none!important}}.ms-paths--stack{grid-template-columns:minmax(0,1fr);gap:.6rem;margin-top:.8rem}.ms-path--choice{width:100%;color:inherit;font:inherit;text-align:left;cursor:pointer;transition:border-color .15s, box-shadow .15s, transform .15s var(--ms-ease);grid-template-columns:auto minmax(0,1fr) auto;align-items:center;gap:.8rem;display:grid}.ms-path--choice:hover{border-color:var(--accent);box-shadow:0 0 0 3px var(--accent-subtle), var(--ms-shadow);transform:translateY(-1px)}.ms-path--choice strong{color:var(--text-strong);font-size:.95rem;display:block}.ms-path--choice small{color:var(--ms-text-2);margin-top:.15rem;font-size:.8rem;display:block}.ms-path--choice .ms-kind{border-radius:10px;width:2.2rem;height:2.2rem}.ms-path--choice[aria-pressed=true]{border-color:var(--accent)}.ms-wizard{gap:.8rem;display:grid}.ms-wizard>.ms-link,.ms-wizard section>.ms-link{justify-self:start}.ms-wizard section{gap:.55rem;display:grid}.ms-wizard section>.ms-card__title,.ms-wizard section>.ms-muted{margin:0}.ms-wizard h4{color:var(--text-strong);margin:.2rem 0 0;font-size:.88rem}.ms-stepper{border-bottom:1px solid var(--border);counter-reset:step;grid-auto-columns:minmax(0,1fr);grid-auto-flow:column;gap:.35rem;margin:0;padding:0 0 .6rem;list-style:none;display:grid}.ms-stepper li{color:var(--muted);text-align:center;justify-items:center;gap:.2rem;font-size:.72rem;font-weight:600;display:grid;position:relative}.ms-stepper li+li:before{content:\"\";background:var(--border-strong);width:calc(100% - 1.8rem);height:2px;position:absolute;top:.7rem;right:calc(50% + .9rem)}.ms-stepper li[data-state=done]:before,.ms-stepper li[data-state=now]:before,.ms-stepper li[data-state=skipped]:before{background:color-mix(in srgb, var(--ok) 60%, var(--border-strong))}.ms-stepper__n{border:2px solid var(--border-strong);background:var(--card);border-radius:999px;place-items:center;width:1.45rem;height:1.45rem;font-size:.68rem;font-weight:750;display:grid}.ms-stepper li[data-state=done] .ms-stepper__n{border-color:var(--ok);color:var(--card);background:var(--ok)}.ms-stepper li[data-state=now]{color:var(--text-strong)}.ms-stepper li[data-state=now] .ms-stepper__n{border-color:var(--accent);color:var(--accent-fg,var(--bg));background:var(--accent);box-shadow:0 0 0 4px var(--accent-subtle)}.ms-stepper li[data-state=skipped] .ms-stepper__n{border-style:dashed}.ms-stepper small{color:var(--muted);font-size:.62rem;font-weight:500}.ms-stepper li[data-soon=true][data-state=later] .ms-stepper__n{border-style:dashed}.ms-who{border:1px solid var(--border);border-radius:var(--ms-radius-sm);background:var(--bg);grid-template-columns:repeat(2,minmax(0,1fr));gap:.5rem;margin:0;padding:.55rem .75rem;font-size:.82rem;display:grid}.ms-who div{gap:.1rem;display:grid}.ms-who dt{color:var(--muted);font-size:.72rem;font-weight:650}.ms-who dd{color:var(--text-strong);margin:0}.ms-who[data-needs=true]{border-color:color-mix(in srgb, var(--warn) 55%, var(--border));background:var(--warn-subtle)}.ms-who[data-needs=true] div+div dd{font-weight:650}.ms-path--choice .ms-path__facts{margin-top:.3rem}.ms-path--choice .ms-path__facts b{color:var(--text-strong);margin-right:.35rem;font-weight:650}.ms-wizard .ms-callout ul{margin:.35rem 0 0;padding-left:1.2rem}.ms-syncbar{border-bottom:1px solid var(--border);background:var(--bg);color:var(--ms-text-2);flex-wrap:wrap;align-items:center;gap:.3rem .55rem;padding:.4rem 1.5rem;font-size:.8rem;display:flex}.ms-syncbar__last{color:var(--text);font-variant-numeric:tabular-nums}.ms-syncbar__every{white-space:nowrap;align-items:center;gap:.3rem;display:inline-flex}.ms-syncbar select{border:1px solid var(--border-strong);background:var(--card);color:var(--text);font:inherit;border-radius:6px;padding:.15rem .4rem}.ms-syncbar .ms-button{gap:.35rem}.ms-syncbar__hint{color:var(--muted);flex:18rem;font-size:.74rem}@keyframes ms-spin-pulse{50%{opacity:.35}}.ms-syncbar__spin{animation:1s ease-in-out infinite ms-spin-pulse}@media (prefers-reduced-motion:reduce){.ms-syncbar__spin{animation:none}}.ms-lanes{margin:1rem 0 0;position:relative}.ms-lanes__hint{color:var(--muted);margin:0 0 .5rem;font-size:.6875rem}.ms-lanes__offline{border-left:3px solid var(--warn);color:var(--text-strong);background:var(--warn-subtle);border-radius:4px;margin:0 0 .5rem;padding:.3rem .55rem;font-size:.75rem}.ms-lanes__before{border:1px solid var(--border-strong);color:var(--ms-text-2);background:var(--card);cursor:pointer;border-radius:999px;align-items:center;gap:.25rem;margin:0 0 .375rem;padding:.125rem .5rem;font-size:.72rem;font-weight:650;display:inline-flex}.ms-lanes__before:hover{color:var(--accent);border-color:var(--accent)}.ms-lanes__scroll{--ms-fade:2.5rem;scrollbar-width:thin;padding:0 0 .5rem;overflow-x:auto}.ms-lanes__band strong:after{content:\"\";width:var(--ms-fade-left,var(--ms-fade));pointer-events:none;background:linear-gradient(to right, var(--ms-band) 15%, color-mix(in srgb, var(--ms-band) 70%, transparent) 55%, transparent);opacity:0;transition:opacity .15s;position:absolute;top:0;bottom:0;left:100%}.ms-lanes__edge{z-index:3;width:var(--ms-fade-right,var(--ms-fade));pointer-events:none;background:linear-gradient(to left, var(--ms-band) 15%, color-mix(in srgb, var(--ms-band) 70%, transparent) 55%, transparent);opacity:0;border-radius:0 12px 12px 0;flex:none;margin-left:auto;transition:opacity .15s;position:sticky;right:0}.ms-lanes__scroll[data-more-left=true] .ms-lanes__band strong:after,.ms-lanes__scroll[data-more-right=true] .ms-lanes__edge{opacity:1}.ms-lanes__canvas{--ms-col:7.5rem;--ms-join:2.5rem;grid-template-columns:3.25rem var(--ms-tracks) minmax(0, 1fr);grid-template-rows:repeat(var(--ms-lane-count,3), minmax(5.5rem, 1fr));gap:.5rem 2.5rem;width:100%;min-width:min-content;padding:2rem .25rem 1rem 0;display:grid;position:relative}.ms-lanes__band{--ms-band:color-mix(in srgb, var(--bg-hover) 55%, var(--bg-elevated));grid-column:1/-1;grid-row:var(--row);background:var(--ms-band);border-radius:12px;align-items:stretch;display:flex}.ms-lanes__band[data-lane=runtime]{--ms-band:color-mix(in srgb, var(--accent-subtle) 45%, var(--bg-elevated))}.ms-lanes__band[data-lane=collab]{--ms-band:color-mix(in srgb, var(--warn-subtle) 30%, var(--bg-elevated))}.ms-lanes__band strong{z-index:3;box-sizing:border-box;background:var(--ms-band);width:3.25rem;color:var(--text-strong);border-radius:12px 0 0 12px;align-items:center;padding:0 .375rem;font-size:.75rem;font-weight:700;line-height:1.3;display:flex;position:sticky;left:0}.ms-lanes__links{z-index:1;pointer-events:none;position:absolute;inset:0;overflow:visible}.ms-lanes__link{fill:none;stroke:var(--border-strong);stroke-width:1.75px;stroke-linecap:round;stroke-linejoin:round}.ms-lanes__arrow path{fill:var(--border-strong)}[data-state=done]>.ms-lanes__link{stroke:color-mix(in srgb, var(--ok) 60%, var(--border))}.ms-lanes__arrow[data-state=done] path{fill:color-mix(in srgb, var(--ok) 60%, var(--border))}[data-state=active]>.ms-lanes__link{stroke:var(--accent);stroke-dasharray:6 5;animation:1s linear infinite ms-lanes-flow}.ms-lanes__arrow[data-state=active] path{fill:var(--accent)}[data-state=fail]>.ms-lanes__link{stroke:color-mix(in srgb, var(--danger) 80%, var(--border))}.ms-lanes__arrow[data-state=fail] path{fill:color-mix(in srgb, var(--danger) 80%, var(--border))}[data-state=pending]>.ms-lanes__link{stroke:var(--muted);stroke-dasharray:4 4}.ms-lanes__arrow[data-state=pending] path{fill:var(--muted)}[data-state=broken]>.ms-lanes__link{stroke:var(--warn);stroke-dasharray:8 6}.ms-lanes__arrow[data-state=broken] path{fill:var(--warn)}[data-state=retry]>.ms-lanes__link{stroke:var(--warn);stroke-dasharray:5 4}.ms-lanes__arrow[data-state=retry] path{fill:var(--warn)}[data-join=true]>.ms-lanes__link{stroke:var(--accent);stroke-width:2.5px;stroke-dasharray:none;animation:none}[data-join=true][data-state=done]>.ms-lanes__link{stroke:color-mix(in srgb, var(--ok) 60%, var(--border))}.ms-lanes__arrow[data-state=join] path{fill:var(--accent)}.ms-lanes__tag{fill:var(--warn);paint-order:stroke;stroke:var(--bg-elevated);stroke-width:3px;font-size:10px;font-weight:700}[data-join=true]>.ms-lanes__tag{fill:var(--accent)}@keyframes ms-lanes-flow{to{stroke-dashoffset:-22px}}.ms-lnode{z-index:2;grid-row:var(--row);grid-column:var(--col);border:1px solid var(--border);border-left:3px solid var(--ms-tone,var(--border-strong));min-width:0;min-height:5rem;color:var(--text);background:var(--card);font:inherit;text-align:left;cursor:pointer;box-shadow:0 1px 2px color-mix(in srgb, var(--text) 6%, transparent);border-radius:12px;align-content:start;align-self:center;gap:.25rem;padding:.5rem .5rem .5rem .625rem;transition:transform .15s,box-shadow .15s,border-color .15s;display:grid;position:relative}.ms-lnode[data-tone=ok]{--ms-tone:var(--ok)}.ms-lnode[data-tone=run]{--ms-tone:var(--accent)}.ms-lnode[data-tone=fail]{--ms-tone:var(--danger)}.ms-lnode[data-tone=warn]{--ms-tone:var(--warn)}.ms-lnode:hover{border-color:var(--border-strong);border-left-color:var(--ms-tone,var(--border-strong))}.ms-lnode:focus-visible{outline:2px solid var(--accent);outline-offset:2px}.ms-lnode[aria-pressed=true]{border-color:var(--accent);border-left-color:var(--ms-tone,var(--accent))}.ms-lnode[aria-current=step]{box-shadow:0 0 0 3px color-mix(in srgb, var(--ms-tone,var(--accent)) 22%, transparent), 0 4px 14px -6px color-mix(in srgb, var(--ms-tone,var(--accent)) 55%, transparent);transform:scale(1.03)}.ms-lnode[data-state=stalled]{border-style:dashed}.ms-lnode[data-reached=false]{border:1px dashed var(--border);min-height:3rem;box-shadow:none;background:0 0;align-content:center;padding:.375rem}.ms-lnode[data-reached=false] .ms-lnode__label{color:var(--muted);white-space:nowrap;font-size:.75rem;font-weight:600}.ms-lnode[data-yours=true]{background:color-mix(in srgb, var(--warn-subtle) 60%, var(--card));border-style:dashed dashed dashed solid}.ms-lnode[data-reached=false] .ms-lnode__top,.ms-lnode[data-reached=false] .ms-lnode__foot{display:none}.ms-lnode__lane{color:var(--muted);font-size:.6875rem;font-weight:700;display:none}.ms-lnode__top{min-height:1rem;display:block}.ms-lnode__kind{display:block}.ms-lnode__seg{white-space:nowrap}.ms-lnode__foot{flex-wrap:wrap;align-items:center;gap:.25rem .375rem;margin-top:.125rem;display:flex}.ms-lnode__now{white-space:nowrap;width:-moz-fit-content;width:fit-content;color:var(--accent-fg,var(--bg));background:var(--ms-tone,var(--accent));border-radius:999px;justify-self:start;padding:0 .375rem;font-size:.625rem;font-weight:700;line-height:1.5}.ms-lnode__kind{min-width:0;color:var(--muted);font-size:.6875rem;font-weight:600;line-height:1.4}.ms-lnode__label{overflow-wrap:break-word;color:var(--text-strong);font-size:.8125rem;font-weight:700;line-height:1.3}.ms-lnode small{overflow-wrap:anywhere;color:var(--ms-text-2);font-size:.6875rem;line-height:1.3}.ms-lnode .ms-lnode__time{color:var(--muted);font-variant-numeric:tabular-nums}.ms-lnode .ms-lnode__words{white-space:nowrap;text-overflow:ellipsis;overflow-wrap:normal;min-width:0;height:1.3em;color:var(--text);font-style:italic;display:block;overflow:hidden}.ms-lnode .ms-lnode__words[data-state=loading],.ms-lnode .ms-lnode__words[data-state=unavailable]{color:var(--muted);font-style:normal}.ms-lnode .ms-lnode__pill{flex:none;gap:.2rem;padding:0 .375rem;font-size:.625rem;line-height:1.5}.ms-lnode .ms-lnode__pill .ms-dot{display:none}.ms-lanes__detail{border:1px solid var(--border);background:var(--bg-elevated);border-radius:12px;gap:.5rem;margin-top:.5rem;padding:.75rem 1rem;display:grid}.ms-lanes__detail[data-open=true]{border-color:var(--border-strong)}.ms-lanes__detail>.ms-muted{margin:0;font-size:.75rem}.ms-lanes__detail header{justify-content:space-between;align-items:flex-start;gap:.5rem;display:flex}.ms-lanes__detail h4{color:var(--text-strong);margin:.125rem 0 0;font-size:.875rem}.ms-lanes__canvas[data-flow=true]{grid-template-rows:auto 1.25rem repeat(var(--ms-lane-count,3), minmax(5.5rem, 1fr))}.ms-lanes__linkrow{pointer-events:none;grid-area:2/1/auto/-1}.ms-lanes__group{display:contents}.ms-lanes__corner{z-index:4;background:var(--bg-elevated);grid-area:1/1/span 2;align-self:stretch;margin:-.25rem 0;position:sticky;left:0}.ms-lanes__step{grid-row:1;grid-column:var(--from) / var(--to);z-index:2;min-width:0;color:var(--ms-text-2);padding:.125rem .5rem;font-size:.75rem;display:flex}.ms-lanes__stepname{min-width:0;max-width:var(--ms-step-room,100%);flex-wrap:nowrap;align-items:center;gap:.5rem;display:flex;position:sticky;left:3.75rem;overflow:hidden}.ms-lanes__step strong{color:var(--text-strong);white-space:nowrap;display:flex}.ms-lanes__step strong>span:first-child{flex:none}.ms-lanes__step strong>span:last-child{text-overflow:ellipsis;min-width:0;overflow:hidden}.ms-lanes__stepname>.ms-status,.ms-lanes__stepname>.ms-badge{flex:none}.ms-lanes__step[data-current=true] strong{color:var(--accent)}.ms-lanes__step .ms-badge{margin-left:0}.ms-lanes__stepband{grid-row:1/-1;grid-column:var(--from) / var(--to);z-index:0;border-left:1px dashed var(--border-strong);pointer-events:none;margin:-.25rem -.5rem}.ms-lanes__stepband[data-current=true]{border:1px solid color-mix(in srgb, var(--accent) 45%, transparent);background:color-mix(in srgb, var(--accent-subtle) 50%, transparent);border-radius:14px}@container drawer (width<=38rem){.ms-lanes__canvas{grid-template-rows:none;grid-template-columns:minmax(0,1fr);row-gap:1.5rem;width:auto;padding:.25rem 0 .5rem}.ms-lanes__canvas[data-flow=true]{grid-template-rows:none}.ms-lanes__step{border-left:3px solid var(--border-strong);grid-area:auto/1;margin-top:.5rem;padding:.25rem 0 .25rem .5rem}.ms-lanes__step[data-current=true]{border-left-color:var(--accent)}.ms-lanes__stepname{background:var(--bg-elevated);padding:0 .25rem;position:static}.ms-lanes__stepband,.ms-lanes__corner,.ms-lanes__linkrow,.ms-lanes__band{display:none}.ms-lnode{grid-area:auto/1;min-height:0;margin-right:3rem}.ms-lnode[aria-current=step]{transform:none}.ms-lnode__lane{display:block}}@media (prefers-reduced-motion:reduce){[data-state=active]>.ms-lanes__link{animation:none}.ms-lnode{transition:none}}.ms-attempts{gap:.4rem;margin-top:.6rem;display:grid}.ms-attempts>ol{gap:.5rem;margin:0;padding:0;list-style:none;display:grid}.ms-attempts>ol>li{border:1px solid var(--border);border-radius:var(--ms-radius-sm);background:var(--bg);padding:.5rem .7rem}.ms-attempts p{margin:0}.ms-attempts small{color:var(--muted)}.ms-attempts__why{color:var(--ms-text-2);font-size:.82rem}.ms-attempts__messages{color:var(--ms-text-2);overflow-wrap:anywhere;gap:.2rem;margin:.35rem 0 0;padding-left:1rem;font-size:.8rem;display:grid}.ms-model{color:var(--ms-text-2);font-size:.78rem;display:block}.ms-model>span{max-width:100%;display:inline-block}.ms-model[data-invoke=fail]{color:var(--danger);font-weight:600}.ms-model__how{color:var(--muted);margin:.5rem 0 0;font-size:.76rem}.ms-model__check>summary{width:-moz-fit-content;width:fit-content;color:var(--muted);cursor:pointer;font-size:.74rem}.ms-model__check p{color:var(--muted);margin:.2rem 0 0;font-size:.74rem}.ms-agent-list li>span>.ms-link{text-align:left;width:-moz-fit-content;width:fit-content;display:block}.ms-detail__meta .ms-link{margin-left:auto}.ms-guide{border-color:color-mix(in srgb, var(--accent) 35%, var(--border));gap:.55rem;margin-bottom:1rem;display:grid}.ms-guide>.ms-eyebrow,.ms-guide>.ms-card__title,.ms-guide>.ms-muted{margin:0}.ms-guide__list{gap:.4rem;margin:0;padding:0;list-style:none;display:grid}.ms-guide__list li{border:1px solid var(--border);border-radius:var(--ms-radius-sm);background:var(--card);grid-template-columns:minmax(0,1fr) auto;align-items:center;gap:.8rem;padding:.55rem .75rem;display:grid}.ms-guide__list strong{color:var(--text-strong);font-size:.9rem;display:block}.ms-guide__list small{color:var(--ms-text-2);margin-top:.1rem;font-size:.8rem;display:block}@container ms (width>=56rem){.ms-guide__list{grid-template-columns:repeat(2,minmax(0,1fr))}}.ms-guide__list small.ms-guide__todo{color:var(--warn);font-weight:600}.ms-guide--status{width:100%;box-shadow:none;border-color:var(--border);margin:1.2rem 0 1rem;display:block}.ms-guide--status>*+*{margin-top:.55rem}.ms-guide--status>summary{cursor:pointer;align-items:center;margin:0;display:flex}.ms-guide--status>summary .ms-count{margin-left:.45rem}.ms-guide--status[open]>summary{margin-bottom:.2rem}.ms-wizard__wait{align-items:center;gap:.55rem;display:flex}.ms-agent-option[aria-disabled=true]{opacity:.6;cursor:not-allowed}@container drawer (width<=38rem){.ms-stepper{grid-template-columns:repeat(auto-fill,minmax(8rem,1fr));grid-auto-flow:row}.ms-stepper li{text-align:left;grid-template-columns:auto 1fr;place-items:center start;column-gap:.45rem}.ms-stepper li small{grid-column:2}.ms-stepper li+li:before{display:none}.ms-who{grid-template-columns:minmax(0,1fr)}}[data-flow=\"0\"]{--ms-flow:var(--info)}[data-flow=\"1\"]{--ms-flow:color-mix(in oklab, var(--accent) 50%, var(--info))}[data-flow=\"2\"]{--ms-flow:var(--accent)}[data-flow=\"3\"]{--ms-flow:color-mix(in oklab, var(--accent) 55%, var(--text))}[data-flow=\"4\"]{--ms-flow:color-mix(in oklab, var(--info) 55%, var(--text))}[data-flow=\"5\"]{--ms-flow:color-mix(in oklab, var(--accent) 45%, var(--ok))}.ms-tcard[data-flow]{background-image:linear-gradient(var(--ms-flow), var(--ms-flow));background-repeat:no-repeat;background-size:100% 3px}.ms-tcard[data-related=true]{border-color:var(--ms-flow);box-shadow:0 0 0 2px color-mix(in srgb, var(--ms-flow) 45%, transparent), var(--ms-shadow-lift)}.ms-flowchip{border:1px solid color-mix(in srgb, var(--ms-flow) 55%, transparent);color:var(--ms-flow);background:color-mix(in srgb, var(--ms-flow) 12%, transparent);white-space:nowrap;border-radius:999px;align-items:center;gap:.3rem;padding:.05rem .5rem;font-size:.66rem;font-weight:700;display:inline-flex}.ms-flowchip[data-tone=warn]:before{content:\"\";background:var(--warn);border-radius:50%;width:.42rem;height:.42rem}.ms-flowsteps{border:1px solid color-mix(in srgb, var(--ms-flow) 40%, var(--border));border-left:3px solid var(--ms-flow);border-radius:var(--ms-radius-sm);background:color-mix(in srgb, var(--ms-flow) 6%, var(--card));margin:0 0 .9rem;padding:.7rem .8rem}.ms-flowsteps__head{flex-wrap:wrap;align-items:center;gap:.3rem .6rem;margin-bottom:.5rem;display:flex}.ms-flowsteps__head h3{color:var(--ms-flow);margin:0;font-size:.82rem}.ms-flowsteps__head .ms-badge{margin-left:0}.ms-flowsteps__list{flex-wrap:wrap;align-items:stretch;gap:.4rem;margin:0;padding:0;list-style:none;display:flex}.ms-flowsteps__list li{align-items:center;gap:.4rem;min-width:0;display:flex}.ms-flowsteps__list li+li:before{content:\"→\";color:var(--muted)}.ms-flowsteps__step{border:1px solid var(--border);border-radius:var(--ms-radius-sm);max-width:15rem;color:var(--card-fg);background:var(--card);text-align:left;gap:.15rem;padding:.4rem .55rem;display:grid}button.ms-flowsteps__step{cursor:pointer}button.ms-flowsteps__step:hover{border-color:var(--ms-flow)}.ms-flowsteps__list li[data-current=true] .ms-flowsteps__step{border-color:var(--ms-flow);box-shadow:0 0 0 2px color-mix(in srgb, var(--ms-flow) 30%, transparent)}.ms-flowsteps__list li[data-needs=true] .ms-flowsteps__step{border-color:var(--warn)}.ms-flowsteps__n{color:var(--ms-flow);font-size:.68rem;font-weight:700}.ms-flowsteps__step .ms-flowsteps__feedback{cursor:help;justify-self:start}.ms-flowsteps__title{color:var(--text-strong);text-overflow:ellipsis;white-space:nowrap;font-size:.8rem;font-weight:600;overflow:hidden}.ms-flowsteps__step .ms-status{justify-self:start}.ms-flowsteps__step .ms-badge{justify-self:start;margin-left:0}.ms-flowsteps__note{margin:.45rem 0 0}.ms-fromzero{gap:.6rem;display:grid}.ms-fromzero p{margin:0}.ms-dw{z-index:40;background:color-mix(in srgb, var(--bg) 60%, transparent);-webkit-backdrop-filter:blur(3px);backdrop-filter:blur(3px);padding:clamp(0rem,2vw,1.25rem);animation:.16s ease-out ms-fade;display:grid;position:absolute;inset:0}.ms-dw__box{border:1px solid var(--border-strong);border-radius:var(--ms-radius);background:var(--bg-elevated);width:min(64rem,100%);min-height:0;max-height:100%;box-shadow:var(--ms-shadow-lift);grid-template-rows:auto auto minmax(0,1fr) auto;margin:0 auto;display:grid;overflow:hidden}.ms-dw__head{align-items:center;gap:.6rem;padding:.85rem 1.1rem .5rem;display:flex}.ms-dw__headline{flex:1;min-width:0}.ms-dw__head h2{color:var(--text-strong);margin:0;font-size:1.02rem}.ms-dw__counter{color:var(--muted);margin:.1rem 0 0;font-size:.76rem}.ms-dw__progress{border-bottom:1px solid var(--border);padding:0 1.1rem .7rem}.ms-dw__bar{gap:.3rem;display:flex}.ms-dw__seg{flex:1;gap:.25rem;display:grid;position:relative}.ms-dw__seg:before{content:\"\";background:var(--bg-hover);border-radius:999px;grid-area:1/1;height:.32rem}.ms-dw__fill{background:var(--accent);height:.32rem;transition:width .2s var(--ms-ease);border-radius:999px;grid-area:1/1}.ms-dw__seg small{color:var(--muted);font-size:.68rem}.ms-dw__seg[data-current] small{color:var(--text-strong);font-weight:700}.ms-dw__layout{min-height:0;display:flex}.ms-dw__main{flex:1;min-width:0;padding:1rem 1.1rem 1.2rem;overflow:auto}.ms-dw__screen{gap:.8rem;max-width:47.5rem;margin:0 auto;display:grid}.ms-dw__screen p,.ms-dw__where{margin:0}.ms-dw__where .ms-badge{margin-left:0}.ms-dw__title{color:var(--text-strong);margin:0;font-size:1.15rem}.ms-dw__title:focus{outline:none}.ms-dw__block{gap:.45rem;display:grid}.ms-dw__block h4{color:var(--muted);letter-spacing:.05em;text-transform:uppercase;margin:0;font-size:.68rem;font-weight:700}.ms-dw__list{gap:.3rem;margin:0;padding-left:1.1rem;font-size:.84rem;display:grid}.ms-dw__form{grid-template-columns:repeat(auto-fit,minmax(min(100%,15rem),1fr));align-items:start}.ms-dw__form>label{align-content:start}.ms-dw__form>.ms-choice,.ms-dw__form>.ms-callout{grid-column:1/-1;margin:0}.ms-dw__fact{font-size:.82rem}.ms-dw__fact span{color:var(--muted)}.ms-dw__cmd{gap:.25rem;min-width:0;display:grid}.ms-dw__cmdhead{justify-content:space-between;align-items:center;gap:.5rem;display:flex}.ms-dw__cmdhead small{color:var(--muted);font-size:.72rem}.ms-dw__cmd pre,.ms-dw__file{border:1px solid var(--border);border-radius:var(--ms-radius-sm);background:var(--bg);color:var(--text);margin:0;padding:.6rem .75rem;font-size:.76rem;overflow:auto}.ms-dw__cmd code{overflow-wrap:anywhere;white-space:pre-wrap}.ms-dw__file{white-space:pre;max-height:15rem}.ms-dw__errors ul{gap:.25rem;margin:0;padding-left:1.1rem;font-size:.8rem;display:grid}.ms-dw__check{cursor:pointer;align-items:flex-start;gap:.45rem;font-size:.82rem;display:inline-flex}.ms-app .ms-dw__check input{width:auto;accent-color:var(--accent);margin-top:.15rem}.ms-dw__panel{border-left:1px solid var(--border);background:var(--card);flex:none;width:min(18rem,45%);padding:.8rem;overflow:auto}.ms-dw__panel ol{gap:.1rem;margin:.4rem 0 .6rem;padding:0;list-style:none;display:grid}.ms-dw__jump{width:100%;color:var(--ms-text-2);font:inherit;text-align:left;cursor:pointer;background:0 0;border:0;border-radius:8px;align-items:flex-start;gap:.5rem;padding:.35rem .45rem;font-size:.8rem;display:flex}.ms-dw__jump:hover{background:var(--bg-hover)}.ms-dw__jump[data-state=now]{color:var(--text-strong);background:var(--accent-subtle);font-weight:650}.ms-dw__jump--cleanup{border-top:1px solid var(--border);border-radius:0;padding-top:.6rem}.ms-dw__n{background:var(--bg-hover);border-radius:999px;flex:none;place-items:center;width:1.3rem;height:1.3rem;font-size:.68rem;display:grid}.ms-dw__jump[data-state=done] .ms-dw__n{color:var(--accent-fg,var(--bg));background:var(--ok)}.ms-dw__foot{border-top:1px solid var(--border);align-items:center;gap:.8rem;padding:.7rem 1.1rem;display:flex}.ms-dw__foot>:last-child{margin-left:auto}.ms-dw__why{color:var(--warn);font-size:.76rem}@media (max-width:40rem){.ms-dw__layout{position:relative}.ms-dw__panel{width:min(18rem,85%);box-shadow:var(--ms-shadow-lift);position:absolute;inset:0 0 0 auto}}", h = [
	"handing_off",
	"running",
	"needs_confirm",
	"resumed",
	"ended",
	"unknown"
], g = (e) => typeof e.feedback_rounds == "number" ? e.feedback_rounds !== 0 : null, _ = (e) => e.rounds_used + 2, v = (e, t) => !!(t && e.feedback?.retired_task_ids?.includes(t));
function y(e) {
	let t = e.feedback?.current_round;
	return t ? e.attempts?.filter((e) => e.feedback_round === t && e.role !== "collaborator" && e.task_id).at(-1)?.task_id ?? null : null;
}
var b = 4e3;
function x(e) {
	return e.trim() ? e.length > 4e3 ? "feedback_too_long" : /mention:\/\/|(?:^|[\s([])@[A-Za-z0-9_][\w.-]*/m.test(e) ? "mention_not_allowed" : e.trimStart().toLowerCase().startsWith("/note") ? "feedback_note_prefix" : null : "feedback_empty";
}
function S(e) {
	let t = e;
	return !!(t && typeof t == "object" && t.connection && typeof t.connection.status == "string" && Array.isArray(t.tasks) && Array.isArray(t.needs_you) && t.counts && typeof t.counts == "object");
}
var C = {
	handing_off: "run",
	queued: "run",
	running: "run",
	retrying: "warn",
	stalled: "warn",
	needs_confirm: "warn",
	resumed: "ok",
	failed: "fail",
	cancelled: "idle",
	abandoned: "idle",
	unreachable: "off"
};
function w(e) {
	let t = /* @__PURE__ */ new Map();
	for (let n of e) n.flow && !t.has(n.flow.id) && t.set(n.flow.id, t.size % 6);
	return t;
}
var T = (e) => e.title || e.steps[0]?.title || "";
function E(e) {
	return h.map((t) => ({
		stage: t,
		tasks: e.filter((e) => (h.includes(e.stage) ? e.stage : "unknown") === t)
	})).filter((e) => e.stage !== "unknown" || e.tasks.length > 0);
}
function D(e) {
	let t = (t) => e.by_stage?.[t] ?? 0;
	return {
		handing: t("handing_off"),
		running: t("running"),
		unknown: t("unknown")
	};
}
var O = (e) => e.needs_user.find((e) => e.kind === "confirm_result")?.final_task_id ?? null, k = (e, t) => t?.task_id ?? e?.result.raw_ref.task_id ?? null, A = (e) => e?.result.artifacts.find((e) => e.kind === "commit")?.value ?? null, j = /* @__PURE__ */ new Set([
	"confirm_result",
	"cancel",
	"rerun",
	"dismiss",
	"abandon",
	"add_feedback"
]);
function M(e) {
	let t = e.launched_by;
	if (t?.via === "app") return { via: "app" };
	if (t?.via === "bot") {
		let e = t.bot_name || t.bot_slug;
		return e ? {
			via: "bot",
			name: e
		} : null;
	}
	return null;
}
var N = (e) => e.status_code === "failed" && e.dismissed === !0, P = (e) => e.buttons.map((e) => e.action === "confirm_result" ? {
	...e,
	action: "view_result"
} : e);
function F(e) {
	let t = Array.isArray(e.result.files) ? e.result.files : [];
	return {
		rejected: t.filter((e) => e.status !== "downloaded" && e.status !== "pending").length,
		pending: t.filter((e) => e.status === "pending").length
	};
}
function I(e) {
	let t = e.local_step_id;
	return !t || t.startsWith("bot:") || t === "page" && e.launched_by?.via === "app" ? null : t;
}
function ee(e) {
	if (!e || typeof e != "object") return null;
	let { text: t, truncated: n } = e;
	return typeof t == "string" && t.trim() ? {
		text: t,
		truncated: n === !0
	} : null;
}
function L(e, t) {
	return t === "rerun" ? e.rerun_blocked ?? null : null;
}
function R(e) {
	if (!e) return null;
	try {
		let t = new URL(e);
		return t.protocol === "https:" || t.protocol === "http:" ? t.href : null;
	} catch {
		return null;
	}
}
function te(e) {
	try {
		let t = new URL((e ?? "").trim()).hostname.replace(/^\[|\]$/g, "");
		return t === "localhost" || t === "::1" || /^127(\.\d{1,3}){3}$/.test(t);
	} catch {
		return !1;
	}
}
var z = (e, t) => e === "multica_rest_unreachable" && te(t.multica_url), ne = (e) => e.truth === "local_record";
function re(e, t, n) {
	return e === (t ?? "") ? n ?? "" : e;
}
var ie = (e) => {
	try {
		return new URL(e.trim()).origin;
	} catch {
		return e.trim().replace(/\/+$/, "");
	}
};
function B(e, t) {
	return te(e) && (!t.trim() || ie(t) === ie(e));
}
var ae = (e) => {
	try {
		return e ? new URL(e).origin : null;
	} catch {
		return null;
	}
};
function V(e, t) {
	return e === "browser" ? {
		path: "/login/start",
		body: {
			multica_url: t.url,
			app_url: t.webUrl,
			workspace_id: t.workspace,
			storage: t.storage,
			locale: t.locale
		}
	} : {
		path: "/connection",
		body: {
			multica_url: t.url,
			workspace_id: t.workspace,
			pat: t.pat,
			storage: t.storage,
			web_url: t.webUrl
		}
	};
}
var oe = (e) => e.connection.workspace_slug?.trim() || null;
function se(e) {
	let t = e.status === "downloaded" ? e.href : null;
	if (!t || !t.startsWith("/apps/agent-space-multica/api/artifacts/")) return null;
	let n = t.slice(40);
	return n && !n.split("/").some((e) => e === "" || e === "." || e === "..") && !/[\\?#]|%2f|%5c|%2e%2e/i.test(n) ? t : null;
}
var ce = {
	png: {
		kind: "image",
		mime: "image/png"
	},
	jpg: {
		kind: "image",
		mime: "image/jpeg"
	},
	jpeg: {
		kind: "image",
		mime: "image/jpeg"
	},
	gif: {
		kind: "image",
		mime: "image/gif"
	},
	txt: {
		kind: "text",
		mime: "text/plain"
	},
	md: {
		kind: "text",
		mime: "text/plain"
	},
	csv: {
		kind: "text",
		mime: "text/plain"
	},
	json: {
		kind: "text",
		mime: "text/plain"
	}
};
function le(e) {
	let t = /\.([a-z0-9]+)$/i.exec(e)?.[1]?.toLowerCase();
	return t && Object.prototype.hasOwnProperty.call(ce, t) ? ce[t] : null;
}
function H(e) {
	return typeof e != "number" || !Number.isFinite(e) || e < 0 ? null : e < 1024 ? `${e} B` : e < 1048576 ? `${(e / 1024).toFixed(1)} KB` : `${(e / 1024 / 1024).toFixed(1)} MB`;
}
function ue(e) {
	let t = (e) => e.mine === !0 ? "mine" : e.mine === !1 ? "shared" : "unsorted";
	return [
		"mine",
		"shared",
		"unsorted"
	].map((n) => {
		let r = e.filter((e) => t(e) === n);
		return {
			key: n,
			online: r.filter((e) => e.runtime?.status === "online"),
			offline: r.filter((e) => e.runtime?.status !== "online")
		};
	}).filter((e) => e.key !== "unsorted" || e.online.length + e.offline.length > 0);
}
function de(e, t) {
	return e ? e.startsWith("manual:") ? t ? t.state === "done" ? {
		via: "botDone",
		ref: t.bot_ref
	} : {
		via: "botPending",
		ref: null
	} : {
		via: "manual",
		ref: null
	} : {
		via: "bot",
		ref: e
	} : null;
}
function fe(e) {
	let t = e.runtimes.filter((e) => e.status === "online").length, n = e.agents.filter((e) => e.runtime?.status === "online").length, r = {
		connect: e.connection.status === "connected",
		runtime: t > 0,
		agent: n > 0
	};
	return {
		done: r,
		next: r.connect ? r.runtime ? r.agent ? "launch" : "agent" : "runtime" : "connect",
		onlineRuntimes: t,
		onlineAgents: n
	};
}
function pe(e, t) {
	let { done: n, onlineRuntimes: r, onlineAgents: i } = fe(t), a = t.agents.length;
	return {
		connect: n.connect ? oe(t) || e.setup.connectDone : t.connection.status === "not_available" ? e.pill.unreachable : e.setup.connectTodo,
		runtime: n.runtime ? e.setup.runtimeDone(r) : t.runtimes.length ? e.setup.runtimeOffline(t.runtimes.length) : e.setup.runtimeTodo,
		agent: n.agent ? e.setup.agentDone(i) : a ? e.setup.agentsOffline(a) : e.setup.agentTodo
	};
}
var U = {
	runner: "ec2_runner",
	device: "personal_device",
	agentcore: "agentcore"
}, me = (e) => e === "device" ? [
	"a1",
	"a3b",
	"device",
	"a7",
	"a8"
] : [
	"a1",
	"now",
	"a7",
	"a8"
];
function W(e) {
	let t = e.model, n = t?.model_id ?? null, r = t?.last_invoke_ok === !0 ? "ok" : t?.last_invoke_ok === !1 ? "fail" : "unchecked";
	return {
		model: n === "default" ? null : n,
		isDefault: n === "default",
		auth: t?.auth || "unknown",
		invoke: r,
		failure: r === "fail" ? t?.last_failure_reason ?? null : null,
		at: r === "unchecked" ? null : t?.checked_at ?? null
	};
}
var G = {
	ec2_runner: ["iam", "key"],
	agentcore: ["agentcore"],
	personal_device: ["local"]
};
function he(e) {
	return !!(e && typeof e.openChat == "function");
}
function ge(e) {
	let t = e.open_chat_ref;
	return t && t.kind === "member_thread" && /^member-[a-z0-9][a-z0-9-]*$/.test(t.slot_key) ? t.slot_key : null;
}
var _e = [
	"b1",
	"b2",
	"b3",
	"b4",
	"b5"
], ve = /* @__PURE__ */ new Set(["b3", "b5"]), ye = (e) => /^arn:aws[a-z-]*:secretsmanager:[a-z0-9-]+:\d{12}:secret:\S+$/.test(e.trim()), be = (e, t) => e.device_prefixes?.[t] ?? "", xe = (e) => (e || "").toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 24);
function Se(e, t) {
	let n = be(e, t);
	if (t === "personal_device") return `${n}${xe(e.connection.me_name) || "me"}`;
	let r = new Set(e.runtimes.map((e) => e.device_name).filter(Boolean)), i = (e.capacity?.[t]?.total ?? 0) + 1;
	for (; r.has(`${n}${i}`);) i += 1;
	return `${n}${i}`;
}
function Ce(e, t) {
	let n = e.trim();
	return n ? n.includes(")") || n.includes("(") || n.includes(" · ") || /\s/.test(n) ? "reserved" : t && !n.startsWith(t) ? "prefix" : null : "empty";
}
function we(e) {
	let t = [
		"ec2_runner",
		"personal_device",
		"agentcore",
		"unknown"
	], n = e.runtimes.filter((e) => e.status === "online");
	return {
		groups: [.../* @__PURE__ */ new Set([...t, ...n.map((e) => e.kind)])].map((e) => ({
			kind: e,
			runtimes: n.filter((t) => t.kind === e)
		})).filter((e) => e.runtimes.length > 0),
		offline: e.runtimes.filter((e) => e.status !== "online")
	};
}
function Te(e) {
	let t = e.model?.provider || e.providers?.find((t) => t.runtime_id === e.id)?.provider || e.providers?.[0]?.provider || "", n = e.model?.model_id && e.model.model_id !== "default" ? e.model.model_id : null;
	return {
		name: ke(e.kind, e.device_name || e.name),
		executor: t,
		model: n,
		description: e.device_name || e.name || e.id
	};
}
function Ee(e, t) {
	let n = e.capacity?.[t]?.online;
	return typeof n == "number" ? n : e.runtimes.filter((e) => e.kind === t && e.status === "online").length;
}
function De(e, t, n) {
	let r = R(e.links.new_agent);
	return e.runtimes.filter((e) => e.kind === t).map((e) => ({
		runtime: e,
		online: e.status === "online",
		isNew: !n.has(e.id),
		href: R(e.new_agent_url) ?? r
	})).sort((e, t) => Number(t.online) - Number(e.online) || Number(t.isNew) - Number(e.isNew));
}
var Oe = (e, t) => e.agents.filter((e) => !t.has(e.id));
function ke(e, t) {
	let n = t || "";
	return xe((/\(([^()]+)\)\s*$/.exec(n)?.[1] ?? n).replace(/^\s*(ec2|device|agentcore)\s*[-_ :/.·]\s*/i, "")) || "agent";
}
function Ae(e, t) {
	let n = t.trim();
	if (n) return e.tasks.find((e) => e.ref === n || e.correlation_id === n) ?? e.tasks.find((e) => e.result.raw_ref.task_id === n || e.multica.identifier === n);
}
var je = [
	"bot_dashboard",
	"notifications",
	"bot_wake",
	"crew_bots"
], Me = /* @__PURE__ */ new Set(["not_approved", "bot_not_selected"]);
function Ne(e) {
	let t = e?.items ?? {};
	return [...je.filter((e) => e in t), ...Object.keys(t).filter((e) => !je.includes(e))].map((e) => ({
		key: e,
		...t[e]
	}));
}
function Pe(e, t) {
	let n = Ne(e);
	return n.some((e) => Me.has(e.status) && !t?.includes(`${e.key}:${e.status}`)) ? "missing" : !t && n.length > 0 && n.every((e) => e.status === "unknown") ? "intro" : null;
}
var Fe = (e, t) => Ne(e).filter((e) => t === "missing" ? Me.has(e.status) : t === "intro"), Ie = (e) => Ne(e).filter((e) => Me.has(e.status)).map((e) => `${e.key}:${e.status}`), Le = (e) => e.filter((e) => e.kind !== "reconnect").length, K = (e) => ({
	shown: e.slice(0, 4),
	more: e.slice(4)
});
function Re(e, t) {
	if (!e) return null;
	try {
		let n = new URL(e, t);
		return n.origin === t ? n.pathname + n.search : null;
	} catch {
		return null;
	}
}
var ze = (e, t) => t.name || e.agents.find((e) => e.id === t.id)?.name || t.id.slice(0, 8), Be = (e) => e?.sync_interval_s ?? 30;
function Ve(e) {
	let t = e?.allowed_sync_intervals_s ?? [], n = Be(e);
	return t.includes(n) ? [...t] : [...t, n];
}
var He = (e) => e?.status !== "connected", Ue = (e) => Math.max(2, Math.min(Be(e), 10)) * 1e3;
function We(e, t = Date.now()) {
	if (!e) return null;
	let n = Date.parse(e);
	return Number.isNaN(n) ? null : Math.max(0, Math.round((t - n) / 1e3));
}
var Ge = (e) => (e?.trim().charAt(0) || "?").toUpperCase();
function Ke(e) {
	let t = [];
	return e.title.trim() || t.push("title"), e.agentId || t.push("agent"), {
		missing: t,
		emptyDescription: t.length === 0 && !e.description.trim()
	};
}
// src/setupChat.ts
var qe = "kirocrew";
function Je(e, t) {
	return t ? {
		slotKey: t,
		message: e,
		autoSend: !1
	} : {
		agent: qe,
		message: e,
		autoSend: !1
	};
}
var Ye = [
	"pdf",
	"png",
	"jpg",
	"jpeg",
	"gif",
	"webp",
	"docx",
	"xlsx",
	"pptx",
	"txt",
	"md",
	"csv",
	"tsv",
	"json",
	"yaml",
	"yml",
	"log"
], Xe = Ye.map((e) => `.${e}`).join(","), Ze = (e) => e.includes(".") ? e.slice(e.lastIndexOf(".") + 1).toLowerCase() : "";
function Qe(e, t) {
	return Ye.includes(Ze(e.name)) ? e.size === 0 ? "attachment_empty" : e.size > 20971520 ? "attachment_too_large" : t.length >= 5 ? "attachment_too_many" : t.reduce((e, t) => e + t.size, 0) + e.size > 52428800 ? "attachment_total_too_large" : null : "attachment_type_not_allowed";
}
function $e(e) {
	let t = (e ?? []).filter((e) => e && typeof e.name == "string" && e.name !== "");
	return ["launch", "feedback"].map((e) => ({
		via: e,
		files: t.filter((t) => t.via === e)
	})).filter((e) => e.files.length > 0);
}
function et(e) {
	return e >= 1048576 ? `${(e / 1048576).toFixed(1)} MB` : e >= 1024 ? `${Math.round(e / 1024)} KB` : `${e} B`;
}
var tt = 3e4, nt = 6e5, rt = /* @__PURE__ */ new Map(), it = /* @__PURE__ */ new Map(), at = /* @__PURE__ */ new Map(), ot = /* @__PURE__ */ new Set(), st = 0, ct = null, lt = null;
function ut(e) {
	return rt.get(e) ?? (at.has(e) ? null : void 0);
}
function dt(e, t, n, r = Date.now()) {
	let i = rt.get(n);
	if (i) return Promise.resolve(i);
	let a = it.get(n);
	if (a) return a;
	let o = at.get(n);
	if (o && r < o.retryAt) return Promise.resolve(null);
	let s = () => {
		let e = (o?.count ?? 0) + 1;
		return at.set(n, {
			count: e,
			retryAt: r + Math.min(tt * 2 ** (e - 1), nt)
		}), null;
	}, c = e(`${t}/tasks/${encodeURIComponent(n)}/feedback`).then((e) => {
		let t = ee(e);
		return t ? (rt.set(n, t), at.delete(n), t) : s();
	}, s).finally(() => {
		it.delete(n);
	});
	return it.set(n, c), c;
}
function ft(e, t, n = Date.now()) {
	let r = e && ct === !1;
	if (ct = e, e && (r || (t ?? null) !== lt)) {
		if (lt = t ?? null, r) for (let e of at.values()) e.retryAt = 0;
		if ([...at.values()].some((e) => e.retryAt <= n)) {
			st += 1;
			for (let e of ot) e();
		}
	}
}
function pt(e) {
	return ot.add(e), () => {
		ot.delete(e);
	};
}
var mt = () => st;
function ht(e, t = 40) {
	let n = e.replace(/\s+/g, " ").trim(), r = Array.from(n);
	return r.length > t ? `${r.slice(0, t).join("").trimEnd()}...` : n;
}
// src/copy.ts
function gt(e) {
	return typeof e == "string" && /^zh(?:$|[-_](?:cn|sg|hans)\b)/i.test(e.trim()) ? "zh-CN" : "en";
}
var _t = {
	brandTagline: "Send the work out, the result comes back on its own",
	you: "you",
	nav: {
		label: "Agent Farm sections",
		desk: "Task desk",
		agents: "Agents"
	},
	status: {
		handing_off: {
			label: "Handing off",
			meaning: "Recorded here; the app is creating the issue in Multica and assigning it.",
			next: "Nothing to do; it continues on its own."
		},
		queued: {
			label: "Queued",
			meaning: "The agent has it and is waiting for a runtime to pick it up.",
			next: "Nothing to do yet; you’ll get a hint if it waits too long."
		},
		running: {
			label: "Running",
			meaning: "A runtime is working on it.",
			next: "Nothing to do; it continues on its own."
		},
		retrying: {
			label: "Retrying",
			meaning: "The last attempt didn’t finish, and Multica is trying again.",
			next: "Nothing to do; Multica retries on its own."
		},
		stalled: {
			label: "Stalled",
			meaning: "The runtime is offline and the task stopped halfway.",
			next: "Your call: wait, cancel or rerun."
		},
		needs_confirm: {
			label: "Needs your OK",
			meaning: "The result is back and matched to this task. Read it, then confirm.",
			next: "Read the result, then confirm to pick it up."
		},
		resumed: {
			label: "Picked up",
			meaning: "Confirmed and recorded as picked up, once.",
			next: "Nothing left to do."
		},
		failed: {
			label: "Failed",
			meaning: "Retries ran out, or the agent reported a failure.",
			next: "See why, then rerun, pick another agent, or let it go."
		},
		cancelled: {
			label: "Cancelled",
			meaning: "The task was cancelled. The issue in Multica still shows todo: that is how Multica works (a cancel stops the run, not the issue), and this app never changes issue status. Go by this card.",
			next: "Rerun it if you still need it."
		},
		abandoned: {
			label: "Not picked up",
			meaning: "The result came back, and you chose not to pick it up. Only a mark on this computer; nothing changed in Multica.",
			next: "Nothing waits for you. Hand off a new task if you still need the work."
		},
		unreachable: {
			label: "Can’t reach Multica",
			meaning: "The app can’t read Multica right now, so it doesn’t show old data as if it were current.",
			next: "Check the connection, or sign in again."
		}
	},
	attempt: (e, t) => t ? `attempt ${e} of ${t}` : `attempt ${e}`,
	retryingMeaning: (e) => `The last attempt didn’t finish, and Multica is trying again (up to ${e} attempts in all).`,
	queuedLong: (e) => `Queued for ${e}. Check that the agent’s runtime is online.`,
	meaningLabel: "What this means",
	confirmMeaning: {
		commit_unverified: "The result is back and matched to this task. The agent named a commit that the app has not checked; look at it before you confirm.",
		files_verified: "The agent handed back files; they are downloaded and match the declared size and sha256. Look them over, then confirm.",
		artifact_pending: "The result is back; its files are still downloading. Confirm once they are in.",
		artifact_rejected: "At least one file the agent handed back failed the checks and was rejected. See why under “Files”, then decide.",
		text_only: "The agent handed back a written result, with no files or commit. Read it, then decide.",
		no_structured_result: "The agent did not hand back its result in the expected format. Read its reply, then decide.",
		feedback_round_stale_attempt_id: "The round your feedback started is done, but its result line names the previous round. Its files were not checked or downloaded: read its reply (and its files in Multica), then decide."
	},
	sync: {
		last: (e) => `Last sync ${e}`,
		never: "Not synced yet",
		secondsAgo: (e) => e < 5 ? "just now" : `${e} s ago`,
		every: "Every",
		label: "How often to sync",
		choices: {
			10: "10 seconds",
			30: "30 seconds",
			60: "1 minute",
			300: "5 minutes"
		},
		now: "Sync now",
		syncing: "Syncing…",
		hint: "Shorter is more up to date. While the app’s backend runs, it syncs this often even with this page closed, and rings the bell when a task needs you (once notifications are approved). When the backend isn’t running, a silent catch-up sync runs every 3 minutes, with no bell.",
		saved: (e) => `Syncing every ${e} from now on.`
	},
	dismissedTag: "Let go",
	yourCall: "Your call",
	decideEyebrow: (e) => `${e} · your call`,
	launchedApp: "Handed off from the app page",
	launchedBot: (e) => `Handed off by Bot “${e}”`,
	dismissedNext: "You chose to let it go, so it no longer waits for you. You can still rerun it.",
	collab: {
		meaning: (e, t) => `${e} delivered one round; ${t} is working on it now. The result is decided when it ends.`,
		next: (e, t) => `Nothing to do; it continues on its own. Only ${e}’s result counts. To stop ${t}, wait for it to end, or stop it in Multica.`,
		someone: "another agent"
	},
	resumedMeaning: {
		page: "You confirmed it here, so it is recorded as picked up, once. The app does not continue any step for you.",
		bot: "The Bot confirmed it and continued its own step, once.",
		botPending: (e) => `You confirmed it here. The app wakes ${e} so it continues its own step, once; this changes when it has. If the app may not wake it (see Integrations), ask it in its chat.`,
		botDone: (e) => `You confirmed it here, and ${e} picked it up and continued its own step, once.`
	},
	assignRetrying: (e) => `${e} The app tries again on each sync; after 5 failed tries (or 30 minutes) it is marked failed, and you decide.`,
	assignRetryingNext: "Nothing to do yet. If it keeps failing it becomes “Failed” and waits for you.",
	launchBlocked: "Connect to Multica first: a new task can only be handed off while the app is connected.",
	rerunBlocked: "Rerun isn’t available while another agent is still working on this issue: a rerun would start a new round and replace the one it is working on. Wait until it finishes, or hand off a new task.",
	nextLabel: "Next",
	stage: {
		handing_off: "Handing off",
		running: "Running",
		needs_confirm: "Needs your OK",
		resumed: "Picked up",
		ended: "Ended",
		unknown: "Not visible right now"
	},
	desk: {
		label: "Task desk",
		summary: (e, t) => [
			e.handing ? `${e.handing} handing off` : "",
			`${e.running} running`,
			e.unknown ? `${e.unknown} not visible right now` : "",
			`${t} waiting for you`
		].filter(Boolean).join(" · "),
		columnEmpty: "Nothing here",
		columnCount: (e, t) => `${e}: ${t}`
	},
	needs: {
		title: "Waiting for you",
		empty: "Nothing needs you right now.",
		more: (e) => `${e} more`,
		lastSync: (e) => `Last sync ${e}`,
		kinds: {
			confirm_result: (e) => `“${e}” needs your OK`,
			decide_stalled: (e) => `“${e}” stalled`,
			decide_failed: (e) => `“${e}” failed`,
			reconnect: () => "Multica isn’t connected"
		},
		other: (e) => `“${e}” needs you`,
		signIn: "Sign in to Multica again",
		portForward: "Can’t reach Multica at its address on this computer. Check that the port forward (for example the SSM session) is still running; the next sync picks up again by itself.",
		stalledFor: (e, t) => `“${e}” stalled · ${t}`,
		commitToCheck: (e) => `The result is back; commit ${e} needs you to check it.`,
		resultToCheck: "The result is back; it needs you to check it."
	},
	reasons: {
		feedback_waiting: "Your feedback was sent; waiting for the agent to start the next round.",
		feedback_round_running: "The agent is working on your feedback.",
		feedback_given_up: "You stopped waiting for the round your feedback asked for. The comment stays in Multica; the app no longer follows this task.",
		runtime_offline_task_running: "The runtime is offline; the task stopped halfway.",
		not_configured: "Connect Multica to see and hand off work.",
		not_connected: "Connect Multica to see and hand off work.",
		pat_unavailable: "The app restarted and the token kept in memory is gone. Sign in again to continue.",
		unauthorized: "The token is invalid or expired. Sign in again.",
		cancelled: "It was cancelled.",
		completed_after_cancel: "It finished after it was cancelled; recorded, not used.",
		superseded: "A rerun replaced it.",
		launch_failed: "It wasn’t handed off.",
		abandoned: "You chose not to pick it up."
	},
	actions: {
		confirm_result: "Confirm and pick up",
		view_result: "See the result",
		view: "Details",
		decide: "Decide",
		cancel: "Cancel",
		rerun: "Rerun",
		wait: "Keep waiting",
		sync_now: "Sync now",
		sign_in: "Sign in again",
		check_connection: "Check the connection",
		launch_again: "Hand off a new task",
		open_multica: "Open in Multica ↗",
		dismiss: "Let it go",
		abandon: "Drop it (don’t pick up)",
		add_feedback: "Continue with feedback"
	},
	feedback: {
		title: "Continue with feedback",
		to: (e, t) => `To ${e}, as a comment from you on ${t} in Multica.`,
		label: "Your feedback",
		help: "What to change in this result. Don’t @ anyone: no @name and no mention link (the app adds the one mention of the agent itself).",
		starts: (e) => `This starts round ${e}.`,
		count: (e, t) => `${e} / ${t}`,
		happens: "When you send it:",
		consequences: [
			"A comment from you is posted on the issue, mentioning the agent.",
			"The agent runs one more round on the same issue, from its previous result. That costs model calls.",
			"This result can no longer be confirmed: only the next round’s can.",
			"The comment can’t be unsent here (you can delete it in Multica, but that doesn’t stop the round once it started)."
		],
		many: (e) => `This issue already has ${e} runs. Consider handing off a new task instead.`,
		manyShort: (e) => `${e} runs`,
		agentcore: "This agent runs on AgentCore. It follows your feedback only once the bridge runs launcher 0.1.5; before that it may redo the whole task.",
		send: "Send feedback",
		cancel: "Not now",
		sent: (e) => `Feedback sent. ${e} starts the next round.`,
		node: "Your feedback",
		nodeNote: (e) => `Round ${e} started from your feedback`,
		textLabel: "What you wrote",
		textLoading: "Reading your feedback from Multica…",
		textTruncated: "Shortened here; the full text is in the Multica issue.",
		textUnavailable: "See it in the Multica issue comments.",
		openIssue: (e) => `Open ${e} in Multica`,
		excerptLoading: "Reading your feedback…",
		excerptUnavailable: "Feedback: see the Multica issue",
		lineLabel: "From your feedback: ",
		lineLoading: "reading…",
		lineUnavailable: "see the Multica issue",
		mark: "Has feedback",
		markTitle: (e) => `From your feedback: ${e}`,
		retired: "Replaced by your feedback",
		trigger: "from your feedback",
		roundRunning: (e) => `Round ${e} · continuing from your feedback`,
		roundConfirm: (e) => `Round ${e} · needs your OK`,
		round: (e) => `Round ${e}`,
		on: "On",
		off: "Off",
		settingHelp: "Whether you can send a result back with feedback. There is no limit on the number of rounds.",
		savedOn: "Continue with feedback is on, with no limit on the rounds.",
		savedOff: "Continue with feedback is off.",
		noMention: "Don’t @ anyone: remove the @name or mention link. The app adds the one mention of the agent itself."
	},
	confirm: {
		keep: "Not yet",
		confirm_result: {
			title: (e) => `Confirm “${e}” and pick it up?`,
			body: (e) => `It is recorded as picked up, once. The app does not continue any step for you; the result and files stay here.${e ? ` Commit ${e} hasn’t been checked against the remote branch; look at the result first.` : ""}`,
			yes: "Confirm and pick up"
		},
		confirmBot: (e, t) => `The app then wakes ${e} so it continues its own step, once (only if you allowed the app to wake it; otherwise ask it in its chat).${t ? ` Commit ${t} hasn’t been checked against the remote branch; look at the result first.` : ""}`,
		cancel: {
			title: (e) => `Cancel “${e}”?`,
			body: (e) => "The app asks Multica to stop this run. Its result won’t come back; you can still rerun it later. The issue in Multica still shows todo afterwards: a cancel stops the run, not the issue. Go by this card.",
			yes: "Cancel the task"
		},
		rerun: {
			title: (e) => `Rerun “${e}”?`,
			body: (e) => "Multica runs it again. If a run is still going, it is cancelled first. The new run shows up at the end of the flow.",
			yes: "Rerun"
		},
		rerunAfterDelivery: "This task was already delivered. A rerun runs the same Multica issue again, and the agent reads its history, so it may just say the work is done. For new or changed work, hand off a new task instead.",
		dismiss: {
			title: (e) => `Let “${e}” go?`,
			body: (e) => "It leaves “Waiting for you”. This is only a mark on this computer; nothing changes in Multica.",
			yes: "Let it go"
		},
		dismissFeedbackWaiting: "The app stops waiting for the round your feedback asked for and stops following this task. Your comment stays on the issue, and if Multica still starts that round, it runs there without the app. This is only a mark on this computer; nothing changes in Multica.",
		abandon: {
			title: (e) => `Drop the result of “${e}”?`,
			body: (e) => "The result is not picked up, and your local flow does not continue from it. It moves to “Ended”. This is only a mark on this computer; nothing changes in Multica.",
			yes: "Drop it"
		}
	},
	guide: {
		eyebrow: "Getting started · step 1",
		title: "Approve these once on the app’s detail page",
		body: "The app can’t approve them for itself. Until you do, everything on this page still works; only the reminders below stay off. “Not approved or not used yet” means the app hasn’t needed it yet, so it can’t tell whether you approved it.",
		meta: {
			who: "You, on the app’s detail page in Kiro Crew",
			confirm: "Needed: you approve each one there, once"
		},
		items: {
			bot_dashboard: {
				title: "Member records",
				body: "Writes a task’s progress to the Dashboard of the Bot that handed it off."
			},
			notifications: {
				title: "Notifications",
				body: "Rings the bell when a task needs you; the link opens that task here."
			},
			bot_wake: {
				title: "Wake a Bot",
				body: "When a result is back, or a task stalls or fails, wakes the Bot that handed it off. Only the task reference is sent. You also tick which Bots may be woken."
			},
			crew_bots: {
				title: "Read your Bots",
				body: "Lists your Bots in Kiro Crew, so this app can show them and open their chats."
			}
		},
		titleMissing: "A few approvals are still missing",
		bodyMissing: "Approve these on the app’s detail page. Everything else is either done or not used yet.",
		botHint: "At least one Bot that handed off a task isn’t ticked under “Bots this app can reach” on the detail page.",
		lastTried: (e) => `Last used ${e}`,
		statusTitle: "Integrations",
		statusHint: "Approved on the app’s detail page. Each status is what happened the last time the app actually used it.",
		lastError: (e, t, n) => `Last error: ${e} failed (${t}), ${n}. It clears by itself once a pass works again.`,
		errorSteps: {
			push_all: "updating the Bot Dashboard",
			follow_up: "ringing the bell or waking a Bot",
			refresh_crew_bots: "reading the Bot list",
			run: "the notification path",
			request_loop: "handling Bot requests"
		},
		other: (e) => `Permission: ${e}`,
		status: {
			ok: "Approved",
			not_approved: "Not approved yet",
			bot_not_selected: "A Bot isn’t ticked",
			rate_limited: "Rate limited; tried again later",
			error: "Last try failed",
			unknown: "Not approved or not used yet",
			unavailable: "Not available here"
		},
		open: "Open the app’s detail page",
		dismiss: "Got it",
		afterConnect: (e) => `After you connect, ${e === 1 ? "one approval remains" : `${e} approvals remain`} on the app’s detail page. They can wait.`
	},
	toasts: {
		taskNotFound: "That task isn’t on the board. It may belong to another workspace.",
		confirmed: "Recorded as picked up.",
		confirmedBot: (e) => `Picked up. The app wakes ${e} to continue its step.`,
		cancelRequested: "Cancel requested. The status changes once Multica confirms.",
		rerunStarted: "Rerun started.",
		dismissed: "Done. It no longer waits for you.",
		abandoned: "Dropped. The result won’t be picked up.",
		waiting: "Left as is. It stays in “Waiting for you” until its status changes.",
		synced: "Synced.",
		connected: (e) => `Connected as ${e}.`,
		webUrlSaved: (e) => `Multica links now open ${e}.`,
		disconnected: "Disconnected, and the token on this computer is deleted. Remember to revoke it in Multica.",
		resultBack: (e) => `The result of “${e}” is back. Check it, then pick it up.`
	},
	flow: {
		label: (e) => `Flow of ${e}`,
		nodes: {
			local: "Recorded here",
			issue: "Multica issue",
			dispatch: "Dispatched",
			run: "Run",
			conclusion: "Result",
			resume: "Picked up"
		},
		kinds: {
			local: "Local",
			issue: "Multica",
			dispatch: "Dispatch",
			run: "Run",
			conclusion: "Result",
			resume: "Pick up",
			feedback: "Your feedback"
		},
		states: {
			done: "Done",
			active: "In progress",
			waiting: "Not yet",
			running: "Running",
			completed: "Done",
			failed: "Failed",
			stalled: "Offline",
			cancelled: "Cancelled",
			skipped: "Skipped"
		},
		current: "Now",
		yourTurn: "Your turn",
		yourTurnTitle: "Your OK",
		yourTurnDetail: "This step waits for you: read the result above, then press “Confirm and pick up”. It is recorded once; a Bot that handed it off is woken to continue its own step.",
		before: (e) => e === 1 ? "1 step before this" : `${e} steps before this`,
		retrying: "retrying",
		broken: "connection lost",
		retry: "retry",
		hint: "Click a step to see its details below. Arrow keys move between steps; Esc closes the details.",
		runsHidden: "Can’t reach Multica: runs are not shown for now.",
		detailEmpty: "Pick a step above and its details show here.",
		lanes: {
			crew: {
				label: "Your Kiro Crew",
				hint: "The local step is handed off here, and picks up here"
			},
			multica: {
				label: "Multica",
				hint: "The record of the task, who it went to, and its result"
			},
			runtime: {
				label: "Runtime",
				hint: "The machine doing the work"
			},
			collab: {
				label: "Other agents",
				hint: "Other Multica agents on the same issue: asked in by a comment, reassigned, or woken by the platform"
			}
		},
		attemptNo: (e) => `Run · attempt ${e}`,
		runKind: (e, t) => `Run · attempt ${e}${t ? ` · ${t}` : ""}`,
		collabKind: (e) => `Other agent · run ${e}`,
		trigger: (e, t) => ({
			mention: t ? `Asked in by ${t}’s comment` : "Asked in by a comment",
			reassign: "Reassigned to it",
			wakeup: "Woken by the platform",
			rerun: "Rerun",
			other: "Another agent"
		})[e] ?? "",
		triggerLabel: "Started by",
		collabNote: "Another agent’s run on the same issue: shown here, never the result. Its files are not downloaded, and it can’t be cancelled or rerun from this app.",
		envUnknown: "Runtime not known yet",
		close: "Close details",
		edge: (e, t, n) => `${e} → ${t} (${n})`,
		edgesLabel: "Links between steps",
		edgeStates: {
			done: "done",
			active: "in progress",
			fail: "failed",
			pending: "not yet",
			broken: "connection lost",
			retry: "retried"
		},
		fields: {
			localStep: "Local step",
			launchedBy: "Handed off by",
			ref: "Reference",
			at: "Time",
			issue: "Multica issue",
			agent: "Assigned to",
			runtime: "Runtime",
			kind: "Type",
			device: "Device",
			runtimeStatus: "Runtime status",
			started: "Started",
			ended: "Ended",
			failure: "Why it stopped",
			superseded: "Replaced by a rerun",
			task: "Task ID",
			messages: "Messages",
			result: "Result",
			commit: "Commit",
			state: "State",
			resumeRef: "Picked up by"
		},
		resumedBy: {
			manual: "You confirmed it here",
			bot: "The Bot confirmed it and continued",
			botPending: "You confirmed it here; the Bot hasn’t continued yet",
			botDone: "You confirmed it here; the Bot continued"
		},
		resumeBotRef: "Bot noted",
		resultAbove: "The full result is in the result section above.",
		notReached: "This step hasn’t happened yet."
	},
	result: {
		title: "Result",
		source: {
			output: "From the task output",
			issue_comment: "From the Multica comment"
		},
		truncated: "Only the first part is shown; the full text is in Multica.",
		expand: "Show all",
		collapse: "Show less",
		empty: {
			not_finished: "Still going. The result shows up here once it’s back.",
			no_text: "The agent returned no text.",
			cancelled: "Cancelled, so there is no result to pick up.",
			restricted: "This project’s content is restricted and stays hidden."
		},
		seeInMultica: (e) => `Open ${e} in Multica to see the full record.`,
		openInMultica: (e) => `Open ${e} in Multica`,
		artifacts: "What it produced",
		kinds: {
			commit: "Commit",
			branch: "Branch",
			pr: "Link",
			link: "Link",
			multica_issue: "Multica issue",
			file: "File"
		},
		unchecked: "Needs your OK",
		failureTitle: "Why it failed",
		lastAttempt: "Why the last attempt didn’t finish",
		filesTitle: "Files",
		fileStates: {
			downloaded: "Downloaded",
			rejected: "Rejected",
			pending: "Downloading / waiting to retry"
		},
		fileReasons: {
			name_has_path: "The name contains a path (/, \\ or ..), so it was not accepted.",
			too_large: "Larger than 100 MiB.",
			attachment_missing: "Multica has no such attachment.",
			attachment_wrong_task: "The attachment belongs to another task.",
			uploader_not_agent: "It wasn’t uploaded by an agent.",
			uploader_mismatch: "It was uploaded by someone other than this task’s agent.",
			size_mismatch: "Its size doesn’t match what the agent declared.",
			attachment_not_declared: "It is attached to the task, but the agent’s result doesn’t list it.",
			sha256_mismatch: "Its sha256 doesn’t match what the agent declared; it may have been changed.",
			redirect_not_https: "The download was redirected to a non-https address.",
			redirect_not_allowed: "The download was redirected to an address that isn’t allowed (private network or this machine).",
			redirect_without_location: "The download redirect gave no address.",
			too_many_redirects: "The download was redirected too many times.",
			download_failed: "The download failed 5 times in a row.",
			invalid_id: "The attachment id isn’t valid.",
			invalid_task_id: "The task id isn’t valid."
		},
		downloadHttp: (e) => `The download failed (HTTP ${e}).`,
		rejectedRaw: (e) => `Rejected (${e})`,
		download: "Download",
		downloadName: (e) => `Download ${e}`,
		preview: "Preview",
		hidePreview: "Hide preview",
		previewCut: "Only the beginning is shown.",
		fileFailed: "Couldn’t fetch the file. Try again after the next sync.",
		pendingHint: "The next sync (about 30 seconds) will update this.",
		rejectedHint: (e) => e === 1 ? "1 file failed the checks and was rejected. If you confirm, only the downloaded files are used." : `${e} files failed the checks and were rejected. If you confirm, only the downloaded files are used.`,
		pendingConfirmHint: (e) => e === 1 ? "1 file is still downloading; better to confirm once it’s in." : `${e} files are still downloading; better to confirm once they’re in.`,
		sha: "sha256",
		stalledTitle: "Why it stopped",
		suggestion: "What to do",
		raw: "Raw record",
		rawFields: {
			issue: "Issue",
			task: "Task ID",
			comment: "Comment ID",
			channel: "Result channel",
			task_status: "Multica status",
			failure_reason: "failure_reason",
			runtime_status: "Runtime"
		},
		rawHint: "For troubleshooting: search for the issue ID in Multica to see every attempt and message.",
		attemptsTitle: "Attempts",
		attemptLine: (e, t) => `Attempt ${e} · ${t}`,
		superseded: "replaced by a rerun",
		noMessages: "No messages kept for this attempt.",
		messagesNote: "Only short summaries are kept here, and older attempts may be incomplete. The full text is in Multica.",
		copy: "Copy",
		copied: "Copied",
		copyId: (e) => `Copy ${e}`,
		openLink: "Open ↗"
	},
	failure: {
		queued_expired: {
			why: "The task waited in the queue too long and expired before a runtime took it.",
			action: "Check that the agent’s runtime is online, then rerun."
		},
		runtime_offline: {
			why: "The machine running the agent went offline.",
			action: "Rerun it on an agent that is online."
		},
		runtime_access_revoked: {
			why: "The runtime’s access to this task was revoked.",
			action: "Check who owns the runtime and who it’s shared with in Multica, then rerun."
		},
		runtime_reconnect_timeout: {
			why: "The machine running the agent went offline and didn’t come back in time.",
			action: "Check that machine, or rerun on an agent that is online."
		},
		runtime_recovery: {
			why: "The Multica daemon on that machine restarted while this attempt was running, so the attempt was dropped.",
			action: "If Multica is retrying it, wait. If no attempts are left, rerun it."
		},
		timeout: {
			why: "The task ran past its time limit.",
			action: "Rerun it, or split the step into smaller pieces."
		},
		cleanup_unconfirmed: {
			why: "Multica couldn’t confirm the previous run was cleaned up, so it stopped this one.",
			action: "Rerun. If it keeps happening, restart the daemon on that machine."
		},
		cleanup_blocked: {
			why: "Cleanup on the runtime got stuck, so the task couldn’t go on.",
			action: "Check that machine (disk space, leftover processes), then rerun."
		},
		iteration_limit: {
			why: "The agent used up its allowed turns before finishing.",
			action: "Make the step smaller or clearer, then rerun."
		},
		agent_blocked: {
			why: "The agent got stuck and couldn’t go on, for example it needed something it couldn’t get.",
			action: "Read what it said in Multica, give it what it needs, then rerun."
		},
		api_invalid_request: {
			why: "Multica rejected a request for this task as invalid.",
			action: "Look at the task in Multica, then rerun or hand it off again."
		},
		skill_bundle_unavailable: {
			why: "The skills this agent needs couldn’t be loaded on the runtime.",
			action: "Check the agent’s skills in Multica, then rerun."
		},
		runtime_cli_timeout: {
			why: "The executor on the runtime didn’t respond in time.",
			action: "Check the executor on that machine, then rerun."
		},
		environment_prepare_failed: {
			why: "Preparing the work environment failed, for example checking out the code.",
			action: "Check that machine can reach the repository, then rerun."
		},
		invalid_task_identity: {
			why: "Multica couldn’t verify this task’s identity on the runtime.",
			action: "Rerun. If it keeps happening, check the daemon’s version."
		},
		runtime_access_denied: {
			why: "The runtime isn’t allowed to run this task.",
			action: "Check who owns the runtime and who it’s shared with, then rerun on one you can use."
		},
		"agent_error.provider_auth_or_access": {
			why: "The model service refused access (credentials or permissions).",
			action: "Check model access on that runtime (on Bedrock: the role needs bedrock:InvokeModel), then rerun."
		},
		"agent_error.provider_quota_limit": {
			why: "The model’s quota ran out.",
			action: "Wait for the quota to reset or raise it, then rerun."
		},
		"agent_error.provider_capacity_or_rate_limit": {
			why: "The model service was busy or rate-limited.",
			action: "Rerun in a while."
		},
		"agent_error.provider_server_error": {
			why: "The model service returned a server error.",
			action: "Rerun in a while."
		},
		"agent_error.provider_network": {
			why: "The runtime couldn’t reach the model service.",
			action: "Check that machine’s network, then rerun."
		},
		"agent_error.process_failure": {
			why: "The agent’s process exited with an error.",
			action: "Read the run log in Multica, then rerun."
		},
		"agent_error.empty_or_unparseable_output": {
			why: "The agent’s output was empty or couldn’t be read.",
			action: "Read the run log in Multica, then rerun."
		},
		"agent_error.agent_timeout": {
			why: "The agent took too long and was stopped.",
			action: "Rerun it, or split the step into smaller pieces."
		},
		"agent_error.context_overflow": {
			why: "The conversation got too long for the model.",
			action: "Split the step or shorten the description, then rerun."
		},
		"agent_error.missing_config": {
			why: "The executor is missing settings it needs, for example the model.",
			action: "Check the agent’s settings in Multica, then rerun."
		},
		"agent_error.model_not_found_or_unavailable": {
			why: "The chosen model isn’t available here.",
			action: "Pick an available model in the agent’s settings, then rerun."
		},
		"agent_error.runtime_version_unsupported": {
			why: "The executor’s version isn’t supported.",
			action: "Update the executor on that machine, then rerun."
		},
		"agent_error.runtime_missing_executable": {
			why: "The executor isn’t installed on that machine.",
			action: "Install it there, then rerun."
		},
		"agent_error.unknown": {
			why: "The agent failed, and Multica didn’t say why.",
			action: "Read the run log in Multica, then rerun."
		},
		runtime_offline_task_running: {
			why: "The runtime is offline; the task stopped halfway.",
			action: "Wait for it to come back, cancel it, or rerun it."
		},
		no_attempt_result: {
			why: "The agent finished without reporting a result.",
			action: "Ask for a result line in the description, then rerun."
		},
		line_too_long: {
			why: "The result line was too long to read.",
			action: "Ask for a shorter result line, then rerun."
		},
		invalid_json: {
			why: "The result line wasn’t valid JSON.",
			action: "Rerun it."
		},
		unknown_schema_version: {
			why: "The result came in a format the app doesn’t know, so it counts as failed.",
			action: "Update the app, or rerun."
		},
		missing_fields: {
			why: "The result line is missing required fields.",
			action: "Rerun it."
		},
		invalid_field: {
			why: "A field in the result line has a value the app can’t accept.",
			action: "Rerun it."
		},
		no_sha: {
			why: "The result had no valid commit.",
			action: "Rerun once the agent can commit."
		},
		attempt_id_mismatch: {
			why: "The result belongs to a different run.",
			action: "Rerun to get a result for this run."
		},
		create_outcome_unknown: {
			why: "The handoff was interrupted, and it’s unclear whether the issue was created. To avoid a duplicate, the app won’t retry on its own.",
			action: "Check Multica, then hand it off again if needed."
		},
		launch_interrupted_before_issue: {
			why: "The handoff was interrupted while the files were uploading, before the issue was created. Nothing was handed off.",
			action: "Hand it off again. There is no issue to look for in Multica."
		},
		launch_failed: {
			why: "Handing it off failed.",
			action: "Check the connection, then hand it off again."
		}
	},
	failureOther: (e) => `Multica reported a failure (${e}).`,
	failureOtherAction: "Open it in Multica to see what happened, then rerun if needed.",
	pill: {
		label: "Connection",
		connected: (e, t) => e ? `Connected · ${e} · ${t} agents online` : `Connected · ${t} agents online`,
		unreachable: "Can’t reach Multica",
		notConnected: "Not connected"
	},
	off: {
		title: "Connect your Multica first",
		body: "Once connected, every step you hand off shows up here: who has it, how far it got, what came back, and whether you need to act.",
		existingTitle: "I already have Multica",
		existingBody: "Sign in once in your browser (within 10 minutes), or paste a short-lived token.",
		existingCta: "Connect",
		newLater: "No Multica yet? Connect opens a step-by-step wizard to deploy one with CloudFormation in your own AWS account."
	},
	empty: {
		title: "Nothing handed off yet",
		body: "Pick a slow local step, like a full test run or a long build, and hand it to an agent. Keep working on something else; you’ll see here when the result is back.",
		example: (e) => `For example: hand “Run the full integration suite” to ${e}.`,
		exampleNoAgent: "For example: hand “Run the full integration suite” to a cloud agent.",
		agentsTitle: "Agents online",
		noAgents: "No agent is online in this workspace yet. Open the Agents tab to see what you can add.",
		cta: "Hand off your first step"
	},
	setup: {
		title: "Before your first hand-off",
		connect: "Connect to Multica",
		connectTodo: "Not connected yet.",
		connectDone: "Connected.",
		runtime: "Have an online runtime",
		runtimeTodo: "Agents run on a runtime: start the Multica daemon on a computer or a cloud machine and it shows up by itself.",
		runtimeOffline: (e) => `${e} known, none online right now.`,
		runtimeDone: (e) => e === 1 ? "One online." : `${e} online.`,
		agent: "Create an agent in Multica",
		agentTodo: "You create it on Multica’s page, on one of your runtimes; the app takes you there.",
		agentDone: (e) => e === 1 ? "One you can hand work to." : `${e} you can hand work to.`,
		agentsOffline: (e) => e === 1 ? "One known, but its runtime is offline." : `${e} known, but their runtimes are all offline.`,
		launch: "Hand off your first step",
		launchTodo: "Pick an agent and hand it a slow step.",
		states: {
			done: "Done",
			now: "Next",
			later: "Not yet"
		}
	},
	agents: {
		title: "Agents",
		intro: "Agents live in Multica. Here you see which ones you can hand work to and which runtime each runs on; creating and sharing happen on Multica’s own pages.",
		mine: "Mine",
		shared: "Shared with the team",
		none: "None yet.",
		runtimesTitle: "Runtimes",
		kinds: {
			ec2_runner: "Cloud runner",
			personal_device: "Personal computer",
			agentcore: "AgentCore",
			unknown: "Location not known"
		},
		unknownHint: "Multica’s name for it doesn’t say where it runs. Start the daemon with --device-name ec2-<name> (cloud runner), agentcore-<id> (AgentCore) or device-<your name> (a computer), and the type shows here.",
		online: "online",
		offline: "offline",
		statusUnknown: "status unknown",
		runsOnLabel: "Runs on",
		offlineWhy: (e) => `Offline because its runtime is offline: the daemon on ${e} isn’t running.`,
		statusUnknownWhy: "Its runtime’s status isn’t known yet.",
		seen: (e) => `seen ${e}`,
		recentTask: (e) => `Latest task: ${e}`,
		newHere: "New agent here ↗",
		openMultica: "Open agents in Multica ↗",
		unsorted: "Owner not known yet",
		unsortedHint: "The app can’t tell yet whose these are: your Multica account isn’t recorded yet. The next sync fills it in, and then “Mine” sorts itself out.",
		noneIn: (e) => `${e}: none yet.`,
		noRuntimes: "No runtime yet. Agents run on a runtime: start the Multica daemon on a computer or a cloud machine, and it shows up here.",
		noAgentsHasRuntime: (e) => `${e === 1 ? "One runtime is" : `${e} runtimes are`} online, but there’s no agent yet. Create an agent on one of them, then you can hand work to it.`,
		noAgentsNoRuntime: "No agent yet. An agent needs an online runtime to run on, and none is online: prepare a runtime first.",
		offlineMore: (e) => `${e} more offline`,
		handTo: "Hand to it",
		handToLabel: (e) => `Hand a step to ${e}`,
		kindInfo: "How to label the type",
		namingTitle: "How to show the type",
		kindIcons: {
			ec2_runner: "EC2",
			personal_device: "PC",
			agentcore: "AC",
			unknown: "?"
		}
	},
	wiz: {
		back: "Back",
		next: "Next",
		syncNow: "Check now",
		who: "Who does it",
		confirm: "Your OK",
		soon: "Coming soon",
		pilot: "Pilot",
		previewOnly: "Preview only, nothing is saved: these settings are not sent anywhere, and they are gone once you close or finish this wizard. They show what the app will ask for once creating in AWS is built.",
		noLink: "Multica’s web address isn’t known yet, so there’s no direct link. Open Multica and go to Agents.",
		linkReasons: {
			workspace_slug_unknown: "The app doesn’t know this workspace’s web address yet, so there’s no direct link. Sync once and it usually shows up.",
			web_url_unknown: "No Multica web address was saved when you connected, so there’s no direct link. Add it in the connection settings."
		},
		syncFirst: "Sync now",
		connectFirst: "Connect to Multica first. Runtimes and agents show up here once you’re connected.",
		openConnection: "Connection settings",
		online: (e) => `${e} online`,
		newBadge: "New",
		found: "Discovered, online",
		offline: "Offline",
		offlineSeen: (e) => `Offline · last seen ${e}`
	},
	flowA: {
		cta: "Prepare a runtime",
		title: "Prepare a runtime",
		steps: {
			a1: "Type",
			a3b: "Model",
			now: "Step by step",
			device: "Start it",
			a7: "Discovered",
			a8: "Next"
		},
		meta: {
			a1: {
				who: "The app",
				confirm: "Not needed"
			},
			a3b: {
				who: "You choose; the app shows what Multica reports",
				confirm: "Not needed (this version doesn’t call AWS)"
			},
			now: {
				who: "Whoever runs that machine (your ops team or platform owner), on your own infrastructure",
				confirm: "Not needed in the app: it doesn’t call AWS and runs nothing on that machine"
			},
			device: {
				who: "You, on that computer",
				confirm: "Not needed in the app: you run the command yourself; the app never runs anything there"
			},
			a7: {
				who: "The daemon registers with Multica; the app reads it",
				confirm: "Not needed"
			},
			a8: {
				who: "The app",
				confirm: "Not needed"
			}
		},
		a1Title: "What kind of runtime?",
		a1Hint: "This is where agents will run. After it starts, Multica finds it by itself; you then create agents on it in Multica.",
		kinds: {
			runner: {
				title: "Cloud runner",
				body: "An EC2 machine in your AWS account. It keeps working when your laptop is closed; good for long builds and test runs.",
				cost: "EC2 is billed while the machine is on, plus model calls.",
				time: "Your platform owner sets it up from their own terminal with the step-by-step guide: 19 steps, about 45–60 minutes. The app writes the parameter file and one command per step."
			},
			device: {
				title: "My or a teammate’s computer",
				body: "Runs on that computer while it’s on and online. Good for work that needs local files, tools or the internal network.",
				cost: "No cloud machine. Model calls go through that computer’s own sign-in.",
				time: "A few minutes once the Multica CLI is installed."
			},
			agentcore: {
				title: "AgentCore",
				body: "Long tasks (up to about 7.5 hours each) in managed sessions on Amazon Bedrock AgentCore.",
				cost: "Billed per AgentCore session use, plus the bridge machine (EC2) and model calls.",
				time: "Pilot; your platform owner adapts the CloudFormation reference templates that ship with this app and sets it up from their own terminal with the step-by-step guide: 20 steps, about 60–75 minutes."
			}
		},
		costLabel: "Cost",
		timeLabel: "Setup time",
		existing: (e, t) => `Multica has found ${t} of this kind (${e} online).`,
		useDevice: "Use a computer instead",
		alreadyStarted: "It’s already being started elsewhere; wait for it",
		agentcoreSoon: "AgentCore is a pilot. Verified live: a single hand-off through Multica, a long task (about 3 minutes), cancelling it, and the result coming back to this app’s board. Not yet verified: long runs (the no-progress watchdog and the time limit). After a cancel the Multica issue still reads todo; that is Multica’s own behaviour, so go by the card here. The app doesn’t create it: your platform owner provisions it with IaC, and the app explains the steps and finds the runtime once it is online.",
		a3b: {
			title: "Model and how it’s called",
			hint: "Which model the agents here call, and with what. The app, Multica and your Bots never handle a model key.",
			recommended: "Recommended",
			other: "Other way",
			where: "Where the credential lives",
			rows: {
				ec2_runner: {
					recommended: "Bedrock with the instance role (IAM); the role may only call the chosen Claude model",
					other: "Anthropic API key",
					where: "IAM: no key anywhere. API key: in AWS Secrets Manager, read by the runner when it starts"
				},
				agentcore: {
					recommended: "Bedrock with the AgentCore execution role (IAM)",
					other: "Set up by the agent’s own code",
					where: "The execution role"
				},
				personal_device: {
					recommended: "That computer’s own sign-in (for example Claude Code, or its AWS credentials)",
					other: "None",
					where: "Only on that computer"
				}
			},
			checksTitle: "What Multica reports for this kind of runtime",
			checksNone: "There’s no runtime of this kind yet, so nothing to show.",
			deviceCheck: "To check on that computer: run claude in a terminal and see that it answers. If it uses Bedrock, aws sts get-caller-identity should show the account you expect. The app doesn’t collect any credentials.",
			noAws: "This version only keeps your choice on this page. It doesn’t check the region or the role, and doesn’t call AWS."
		},
		fields: {
			name: "Device name",
			nameHelp: (e) => `Multica shows it in the runtime name, so start it with “${e}” to tell where it runs. No spaces, “(”, “)” or “ · ”.`,
			model: "Model",
			modelHelp: "The Claude model the agents on it will call through Bedrock. Check that this region has access to it.",
			auth: "How it calls the model",
			auths: {
				iam: {
					title: "Bedrock with the instance role (recommended)",
					body: "The role may only call the chosen Claude model. No key is stored anywhere."
				},
				key: {
					title: "Anthropic API key",
					body: "You store the key in AWS Secrets Manager yourself; the app only keeps its ARN."
				},
				agentcore: {
					title: "Bedrock with the AgentCore execution role",
					body: "The execution role calls the model; no key is stored."
				},
				local: {
					title: "That computer’s own sign-in",
					body: "The executor uses whatever it is signed in with there. Nothing is copied to the app."
				}
			},
			secretArn: "Secrets Manager ARN",
			secretHelp: "Only the ARN, never the key itself."
		},
		nameProblem: {
			empty: "Give it a name.",
			reserved: "No spaces, “(”, “)” or “ · ” in the name.",
			prefix: (e) => `Without “${e}” at the start, Multica won’t show where it runs. You can still go on.`
		},
		secretProblem: "That doesn’t look like a Secrets Manager ARN (arn:aws:secretsmanager:…).",
		cloud: {
			hint: "The app doesn’t create it and holds no AWS credentials. The deploy wizard walks you (or your platform owner) through it one step at a time: it writes the parameter file and one command per step for the CloudFormation reference templates that ship with this app, and you run them in your own terminal and AWS account. Every AWS write first lists the change and waits for yes.",
			open: "Open the step-by-step guide",
			resumeHint: "Closed it halfway? It opens where you left off.",
			go: "It’s being started; wait for it"
		},
		deviceTitle: "Start it on that computer",
		deviceHint: "Run these on the computer the agent should run on. The app doesn’t collect any credentials.",
		deviceSteps: [
			{
				title: "Sign in to Multica there",
				body: "Install the Multica CLI and sign in with the account that should own the agent."
			},
			{
				title: "Check the executor works there",
				body: "For example, Claude Code is signed in on that computer. Model calls use that computer’s own sign-in."
			},
			{
				title: "Start the daemon",
				body: "It registers the computer with Multica as a runtime. Keep it running while the agent should take work. The device- prefix lets you see at a glance in Multica where it runs: it shows as “Claude (device-<your name>)”."
			}
		],
		a7Title: "Waiting for Multica to find it",
		a7Hint: "Once the daemon starts, Multica finds the runtime by itself; nothing is registered in the app. This list refreshes every 10 seconds.",
		a7Waiting: "Nothing of this kind is online yet. Waiting…",
		a7Slow: (e) => `Still nothing after ${e} minutes. Things to check (the app doesn’t retry anything for you):`,
		a7Tips: {
			device: [
				"Is the daemon still running in that terminal?",
				"Was the CLI signed in to this same Multica workspace?",
				"Can that computer reach Multica’s address?"
			],
			cloud: [
				"Is the daemon running on that machine? See the log of start-runner-daemon.sh or the bridge’s unit.",
				"Can the machine reach Multica’s address?",
				"Does the daemon use the runtime owner account’s PAT?",
				"Is the executor installed and new enough? Below claude 2.0.0 the daemon can’t register."
			]
		},
		a7Pick: "Use this runtime",
		a8Title: "It’s ready for agents",
		a8Body: (e) => `${e} is online in Multica. Next, create an agent on it in Multica.`,
		a8Cta: "Create an agent on this runtime",
		a8Done: "Back to Agents"
	},
	model: {
		unchecked: "Not checked",
		modelIs: (e) => `Model: ${e}`,
		modelUnknown: "Model: unknown (Multica has no record)",
		authIs: (e) => `Call method: ${e}`,
		auth: {
			iam_role: "IAM role",
			api_key_secret: "API key in Secrets Manager",
			local_login: "Local sign-in",
			unknown: "not checked"
		},
		invokeOk: (e) => `Last call worked (${e})`,
		invokeFail: (e) => e ? `Last call failed: ${e}` : "Last call failed",
		invokeUnchecked: "Last call: not checked",
		allUnknown: "Model: shows after its first task",
		howToCheckTitle: "How to check",
		failures: {
			"agent_error.provider_auth_or_access": "no access to the model (credentials or permissions)",
			"agent_error.missing_config": "the executor is missing its model settings",
			"agent_error.model_not_found_or_unavailable": "the model isn’t available here",
			"agent_error.provider_quota_limit": "the model’s quota ran out"
		},
		howToCheck: {
			cloud: "To check: hand it a small step; when it ends, this line shows whether the model call worked. On the machine, the role needs bedrock:InvokeModel for the chosen model in this region.",
			device: "To check: hand it a small step, or run claude on that computer and see that it answers."
		}
	},
	chat: {
		crewTitle: "Bots in this Kiro Crew",
		crewHint: "Their chats live in Kiro Crew. The app only opens the chat; it never sends anything for you.",
		crewEmpty: "No Bots to show yet. Approve “Read your Bots” on the app’s detail page and tick the Bots this app may see.",
		open: "Open chat",
		inMultica: "Chat in Multica ↗",
		unavailable: (e) => `This Kiro Crew can’t open chats from an app yet. Open “${e}” from the Kiro Crew sidebar.`,
		unavailableAll: "This Kiro Crew can’t open chats from an app yet, so there’s no button here. Open these Bots from the Kiro Crew sidebar.",
		botStatus: {
			idle: "idle",
			busy: "busy",
			working: "working",
			online: "online",
			offline: "offline"
		}
	},
	aiSetup: {
		hint: "Or let an AI agent in Kiro Crew ask about your situation and write the scripts. You still run every command yourself; it never calls AWS or Multica.",
		button: "Let AI set it up",
		buttonFor: (e) => `Let AI set it up · ${e}`,
		toBot: "Hand it to my Bot…",
		botLabel: "Bot",
		openInBot: (e) => e ? `Open in its chat · ${e}` : "Open in its chat",
		message: (e, t) => `Use the agent-space-setup skill to help me with “${e}” (flow=${t}). Ask about my situation first, then write the scripts; I run them myself.`,
		copyIntro: "Couldn’t open the chat. Copy this, open a chat in Kiro Crew and paste it:"
	},
	recipeSetup: {
		hint: "Need an environment that isn’t above? The AI agent reads the list of environments that ships with this app and lets you pick one.",
		button: "Let AI set up another environment",
		message: "Use the agent-space-setup skill: list the environments in setup-recipes/ and let me pick one. Ask about my situation first, then write the scripts; I run them myself.",
		runtimeHint: "Rather be guided step by step? Instead of picking a type above, the AI agent lists the environments that ship with this app, asks about your situation, and writes one script per step for you to run and paste back.",
		runtimeMessage: "Use the agent-space-setup skill: I came from \"Prepare a runtime\" and want a runtime. List the environments in setup-recipes/ and let me pick one, with those that set up a runtime first. Ask about my situation first, then write the scripts; I run them myself."
	},
	flowB: {
		cta: "New agent",
		title: "New agent",
		steps: {
			b1: "Runtime",
			b2: "Suggested",
			b3: "In Multica",
			b4: "Back here",
			b5: "Share"
		},
		meta: {
			b1: {
				who: "The app, reading Multica",
				confirm: "Not needed"
			},
			b2: {
				who: "The app suggests; you can change any of it",
				confirm: "Not needed"
			},
			b3: {
				who: "You, on Multica’s page",
				confirm: "Needed: you submit it in Multica"
			},
			b4: {
				who: "The app, reading Multica",
				confirm: "Not needed; a trial step goes through the normal handoff, which you submit"
			},
			b5: {
				who: "You, in Multica (optional)",
				confirm: "Needed: you submit it in Multica"
			}
		},
		b1Title: "Which runtime should it run on?",
		b1Hint: "Runtimes Multica has found, grouped by type.",
		b1None: "No runtime is online, so there’s nowhere to put an agent yet. Prepare one first.",
		b1Prepare: "Prepare a runtime",
		b1OfflineTitle: "Offline (can’t be picked)",
		b2Title: "Suggested settings",
		b2Hint: "Copy these into Multica’s page. The name says where it runs, so it’s easy to pick later.",
		fields: {
			name: "Name",
			description: "Description",
			executor: "Executor and model",
			runtime: "Runtime",
			visibility: "Who can use it",
			share: "Shared with"
		},
		runsOn: (e, t) => e ? `Runs on ${t} (${e})` : `Runs on ${t}`,
		defaultModel: "default model",
		private: "Only you",
		shareNone: "No one (default)",
		b3Title: "Create it in Multica",
		b3Hint: "This opens Multica’s own page. You create the agent and decide who can use it there; the app doesn’t create agents.",
		b3Open: "Open Multica’s new-agent page ↗",
		b3Prefill: "The link preselects this runtime (if Multica doesn’t list it for you, pick one there).",
		agentName: (e, t) => t ? `${e} (${t.toLowerCase()})` : e,
		b3Done: "I’ve created it",
		b4Title: "Back in the app",
		b4Waiting: "No new agent yet. It shows up here a few seconds after you create it in Multica.",
		b4Ready: "Ready",
		b4Try: "Hand it a small step",
		b5Title: "Share it with the team (optional)",
		b5Hint: "Sharing is set in the agent’s settings in Multica. The app doesn’t change who it’s shared with.",
		b5Open: "Open agents in Multica ↗",
		b5Settings: "Open its settings in Multica ↗",
		b5Done: "Done"
	},
	errors: {
		invalid_sync_interval: "That interval isn’t one of the choices. Pick 10 seconds, 30 seconds, 1 minute or 5 minutes.",
		unauthorized: "The token is invalid or expired. Sign in again, or paste a new short-lived token.",
		forbidden: "Multica refused this action: your account doesn’t have permission.",
		multica_rest_unreachable: "Can’t reach Multica right now. Check that the address is reachable, or try again later.",
		not_connected: "Multica isn’t connected yet. Connect it first, then continue.",
		invalid_me_response: "This address doesn’t look like a Multica server. Check it and try again.",
		invalid_json: "Multica sent back something the app can’t read. Make sure the address points at the Multica server.",
		http_error: "Multica returned an unexpected response. Try again later; if it keeps happening, check the server.",
		duplicate_title: "Multica already has a task with this title, so nothing new was created. Use a different title.",
		response_too_large: "Multica’s response was too large to process. Try again later.",
		no_sync_yet: "Syncing for the first time. Give it a few seconds.",
		sync_stale: "Haven’t heard from Multica in a while. Check your network, or sync again.",
		invalid_multica_url: "That address won’t work. Enter the root address of the Multica server, like https://multica.example.com. For a local port-forward, use http://127.0.0.1:<port>.",
		web_url_required: "On a local port-forward the web app and the server are usually on different ports. Fill in the Multica web address (often the one on port 3000).",
		invalid_workspace_id: "Enter your Workspace ID. You’ll find it in Multica’s workspace settings.",
		invalid_pat: "Paste the whole token, with no spaces.",
		mention_not_allowed: "Titles and descriptions can’t @mention anyone. Remove the @ and send again.",
		missing_field: "Almost there: fill in the title and pick an agent.",
		description_too_long: "The description is too long. Keep it under 8,000 characters.",
		unknown_task: "This task wasn’t handed off from here, so it can’t be changed here.",
		not_assignee_task: "This run belongs to another agent on the same issue. Only the agent you handed the task to can be cancelled or rerun here.",
		rerun_while_collaborating: "Another agent is still working on this issue, so a rerun was not started: it would replace the round that agent is working on. Wait until it finishes, or hand off a new task.",
		not_feedback_round: "This run wasn’t started by feedback sent from this app.",
		task_finished: "This agent already delivered this round and another agent is still working on the issue, so there is nothing to cancel here, and the delivered result is kept. To stop the other agent, stop it in Multica.",
		unknown_resumption: "Can’t find this result; it may already be handled. Sync to check.",
		feedback_empty: "Write what the agent should change.",
		feedback_too_long: "The feedback is too long. Keep it under 4,000 characters.",
		feedback_note_prefix: "Feedback can’t start with /note.",
		feedback_already_pending: "Feedback on this task is being sent right now. Wait a moment, then look again.",
		feedback_off: "“Continue with feedback” is turned off in the sync bar.",
		feedback_rounds_used: "All feedback rounds for this task are used. Hand off a new task instead.",
		feedback_not_now: "Feedback can only be sent while a result waits for you, or after a failure.",
		feedback_agent_busy: "A run is queued or running on this issue. Wait for it to end, then send your feedback.",
		feedback_already_sent: "Feedback on this round was already sent. Wait for the next round.",
		feedback_stale: "The task changed since this page was read. Look at it again, then send.",
		feedback_blocked: "Multica did not start a run of the agent (for example: it is private, or its runtime can’t be used). Your comment is on the issue; nothing else changed.",
		resumption_feedback_continued: "Your feedback continued from this result. Confirm the newer one.",
		invalid_feedback_rounds: "“Continue with feedback” can only be on or off.",
		attachment_type_not_allowed: "This type of file can’t be attached. Allowed: PDF, Word, Excel, PowerPoint, images (PNG, JPG, GIF, WebP), text, Markdown, CSV, TSV, JSON, YAML, log.",
		attachment_content_mismatch: "The file’s content doesn’t match its type (for example, an HTML page renamed to .txt), so it can’t be attached. If it starts with HTML tags (such as <div> or <!--), remove them and attach it again.",
		attachment_too_large: "A file can be at most 20 MB.",
		attachment_too_many: "At most 5 files at once.",
		attachment_total_too_large: "The files can be at most 50 MB together.",
		attachment_empty: "The file is empty.",
		attachment_name_invalid: "This file name can’t be used (empty, starting with a dot, or naming someone with @). Rename the file and try again.",
		attachment_unknown: "An attached file is no longer available here. Remove it and attach it again.",
		attachment_expired: "An attached file waited longer than 24 hours and was removed. Attach it again.",
		attachment_already_used: "An attached file was already sent with another task or feedback. Attach it again.",
		attachment_changed: "An attached file changed after it was attached. Remove it and attach it again.",
		attachment_upload_failed: "The files couldn’t be uploaded to Multica, so nothing was handed off. Try again; the files are still attached.",
		attachment_released: "A file was freed while it was being uploaded, so nothing was handed off. Attach it again and retry.",
		launch_interrupted_before_issue: "The handoff was interrupted while the files were uploading. No issue was created, so you can hand it off again right away."
	},
	internalError: "Something went wrong inside the app. Refresh the page and try again.",
	genericError: "That didn’t work. Try again in a moment.",
	paren: (e, t) => `${e} (${t})`,
	backend: {
		unavailable: (e, t) => `The app backend is unavailable (${e}). ${t}`,
		hint404: "The page and the app backend are out of sync. Update this app on the Apps page, then refresh.",
		hint401: "The backend didn’t accept the gateway’s signature. Disable and re-enable this app on the Apps page.",
		hint403: "This app isn’t enabled or trusted yet. Enable it on the Apps page.",
		hint503: "The app backend isn’t running. Disable and re-enable this app on the Apps page, wait a few seconds, then refresh.",
		hintMalformed: "The backend sent data the page can’t read. Update this app on the Apps page, then refresh.",
		hintOther: "Can’t reach the app backend. Wait a few seconds and refresh; if it keeps happening, restart this app on the Apps page."
	},
	launchErrors: {
		createIssue: (e) => `Couldn’t create the task in Multica. ${e}`,
		assign: (e) => `The task was created, but assigning the agent kept failing, so the app stopped trying. ${e}`,
		assignRetrying: (e) => `The task was created, but the agent isn’t assigned yet. ${e}`,
		assignAction: "Check that the agent still exists and that you may use it, then hand off a new task."
	},
	time: {
		never: "not yet",
		justNow: "just now",
		seconds: (e) => `${e}s ago`,
		minutes: (e) => `${e} min ago`,
		underMinute: "under a minute",
		spanMinutes: (e) => `${e} min`,
		spanHours: (e, t) => t ? `${e} h ${t} min` : `${e} h`,
		spanDays: (e, t) => t ? `${e} d ${t} h` : `${e} d`
	},
	login: {
		stepTitle: "Sign in to Multica",
		stepHint: "Sign in once in your browser, and the app requests a 30-day token for you.",
		primary: "Sign in with your browser",
		waiting: "Finish signing in in your browser and this panel connects on its own. The link works for 10 minutes.",
		reopen: "Don’t see the sign-in page? Open it again",
		opens: (e) => `Opens: ${e}`,
		cancel: "Cancel sign-in",
		pasteToggle: "Paste a token instead",
		pasteBack: "Sign in with your browser instead",
		webUrlToggle: "Is the Multica web app at a different address from its server?",
		webUrlLabel: "Multica web address",
		webUrlPlaceholder: "e.g. http://127.0.0.1:3000",
		webUrlHint: "Self-hosted setups often serve the web app on another port, like http://127.0.0.1:3000. Needed for a local port-forward; leave it blank only when the web app is on the address above.",
		errors: {
			state_mismatch: "This sign-in couldn’t be verified, so no credential was saved. Click Sign in again.",
			timeout: "The sign-in timed out and no credential was saved. Click again and finish within 10 minutes.",
			cancelled: "Sign-in cancelled.",
			token_without_expiry: "Multica sent a token with no expiry date, so the app didn’t keep it. Revoke the token named Kiro Crew in Multica, then try again.",
			invalid_token_response: "Multica didn’t issue a token, so no credential was saved. Try again later.",
			unauthorized: "Multica didn’t recognize this sign-in, so no credential was saved. Try again, or paste a token instead.",
			forbidden: "Multica refused to issue a token for this account. No credential was saved.",
			multica_rest_unreachable: "Sign-in finished, but the app can’t reach the Multica server address, so no credential was saved. Check the Multica address above."
		},
		fallbackError: "Sign-in didn’t finish and no credential was saved. Try again, or paste a token instead."
	},
	connect: {
		title: "Connect your Multica",
		editTitle: "Connection",
		intro: "The token goes only to the app’s backend on this computer; the page doesn’t keep it.",
		step1: "Where is Multica?",
		urlLabel: "Multica server address",
		urlHint: "The server’s root address. For a local port-forward, use http://127.0.0.1:<port>.",
		workspaceLabel: "Workspace ID",
		workspaceName: "Workspace",
		workspaceHint: "The workspace’s UUID, from Multica’s workspace settings. Not the short name in the web address.",
		workspacePlaceholder: "xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx",
		urlPlaceholder: "e.g. https://multica.example.com",
		pasteTitle: "Paste a short-lived token",
		patLabel: "Personal access token",
		patPlaceholder: "Create one in Multica settings with a short expiry",
		storageLabel: "Where to keep the token",
		storageFile: "Save on this computer",
		storageFileHint: "Kept in the app’s data folder, readable only by your account. No need to sign in again after a restart.",
		storageMemory: "Keep in memory only",
		storageMemoryHint: "Safer if this computer also runs agents. You’ll sign in again after the app restarts.",
		step3: "Check and save",
		checkBrowser: "After you sign in, the app asks Multica “who am I?” with the new token, and saves only if the answer checks out.",
		checkPaste: "The app asks Multica “who am I?” with this token, and saves only if the answer checks out.",
		checking: "Checking…",
		save: "Check and save",
		nothingSaved: (e) => `${e} No credential was saved.`,
		currentTitle: "Current connection",
		webUrl: "Multica web address",
		webUrlNotSet: "Not set; links use the server address",
		webUrlEdit: "Change",
		webUrlSave: "Save",
		webUrlCancel: "Cancel",
		webUrlHelp: "Links to Multica open this address. Leave it blank to use the server address. Your sign-in stays as it is.",
		webUrlHint: "Links open the server address. A self-hosted web app is usually on another port, such as http://127.0.0.1:3000.",
		webUrlLinkHint: "This may open the server, not the web app.",
		webUrlFix: "Set the web address",
		signedInAs: "Signed in as",
		meUnknown: "Your account isn’t recorded yet; the next sync fills it in.",
		lastSync: "Last sync",
		dangerTitle: "Disconnect and delete the token",
		dangerBody: "The app deletes the saved token and stops syncing with Multica. Local records stay.",
		disconnectConfirm: "Disconnect? You’ll need to sign in again, and you should revoke this token in Multica."
	},
	launch: {
		title: "Hand off a step",
		close: "Close",
		fullscreen: "Full screen",
		exitFullscreen: "Exit full screen",
		againTitle: (e) => `Follow-up: ${e}`,
		stepLabel: "Local step (optional)",
		stepPlaceholder: "For example: run the full test suite",
		stepHint: "You can leave this empty. It names the step on your side that continues once the result is back, so you can tell it apart later; the result finds its way back either way.",
		missing: (e) => `Still needed: ${e.join(", ")}.`,
		titleLabel: "Task title",
		titlePlaceholder: "The title the agent sees in Multica",
		titleHint: "Multica refuses a title it already has; pick a new one each time.",
		descriptionLabel: "Description",
		descriptionPlaceholder: "What to do, and what counts as done.",
		descriptionHint: "No @mentions: Multica would notify people or agents.",
		descriptionEmpty: "The description is empty: apart from any files, the agent only gets the title to go by. You can still hand it off.",
		agentLabel: "Hand to",
		mine: "Mine",
		shared: "Shared with the team",
		runsOn: (e, t) => t ? `${t} · on ${e}` : `runs on ${e}`,
		offlineHint: "Offline: you can pick it; the task waits in the queue until it’s back.",
		noAgents: "This workspace has no agents you can use yet: an agent needs an online runtime, then you create it in Multica.",
		noAgentsCta: "Set one up on the Agents tab",
		previewTitle: "What happens next",
		preview: (e, t, n) => `The app creates an issue in workspace ${e} and assigns it to ${t} (${n}). When the result is back it shows up in “Waiting for you”, and it is picked up only after you confirm.`,
		previewNoAgent: "Pick an agent to see where the task goes.",
		sending: "Handing off…",
		submit: "Hand it off",
		duplicate: (e) => `“${e}” was already handed off; no new task was created.`,
		launched: (e) => `“${e}” is handed off. It shows up under Handing off.`
	},
	attachments: {
		label: "Attachments (optional)",
		add: "Add files",
		drop: "or drop them here",
		limits: "Up to 5 files, 20 MB each, 50 MB together. PDF, Word, Excel, PowerPoint, images, text, Markdown, CSV, TSV, JSON, YAML, log.",
		remove: (e) => `Remove ${e}`,
		uploading: "Getting ready…",
		ready: "Ready",
		when: "The files stay on this computer until you press the button below; then they are uploaded to Multica with it.",
		noDelete: "Once uploaded, the app can’t delete them: to remove a file, delete it on the Multica web page.",
		agentcore: "This agent runs on AgentCore and can’t see attachments yet. Pick an agent on a device or an EC2 runner, or send it without files.",
		unsupported: "This version of Kiro Crew can’t send files from the page. Update Kiro Crew, or ask your Bot to attach them.",
		failed: (e, t) => `${e}: ${t}`,
		busy: "Wait until the files are ready.",
		sentTitle: "Files you sent",
		sentVia: {
			launch: "With the hand-off",
			feedback: "With your feedback"
		}
	},
	flowGroup: {
		chip: (e) => `Flow · step ${e}`,
		chipTitle: (e, t, n) => `${e}: step ${t} of the ${n} handed off so far`,
		title: "Flow",
		named: (e) => `Flow · ${e}`,
		stepsLabel: (e) => `Steps of the flow ${e}`,
		step: (e) => `Step ${e}`,
		current: "This task",
		open: (e, t) => `Open step ${e}: ${t}`,
		offDesk: "No longer on the desk",
		needsYou: "A step of this flow needs you",
		knownSoFar: (e) => e === 1 ? "1 step handed off so far; later steps show up here once they are handed off." : `${e} steps handed off so far; later steps show up here once they are handed off.`,
		continues: (e) => `Continues step ${e}`,
		related: "Same flow as the open task",
		laneLabel: (e) => `Hand-off path of the flow ${e}, every step in one chart`,
		laneHint: "Every step of this flow in order: each hand-off is linked from the pick-up of the step it continues. Scroll sideways (trackpad, Shift + wheel, or arrow keys on a step). Click a step to see its details below; Esc closes them.",
		laneStep: (e, t) => `Step ${e} · ${t}`,
		laneMissing: (e) => `Not drawn: step ${e} is no longer on the desk.`,
		laneBack: (e) => `Back to step ${e}`,
		laneJoin: (e, t, n) => `Step ${e} pick-up → step ${t} hand-off (${n})`
	},
	dw: {
		flows: {
			private: {
				title: "Set up Multica · private",
				short: "Private",
				pick: "Try it on this computer. Nothing is reachable from the internet; you open Multica through two SSM port forwards. Cloud runtimes can’t connect.",
				time: "About 35–45 minutes"
			},
			public: {
				title: "Set up Multica · public",
				short: "Public",
				pick: "For teammates and cloud runtimes: HTTPS on your own domain, behind a load balancer. Needs a domain whose DNS you control and an ACM certificate.",
				time: "About 50–70 minutes, plus DNS"
			},
			ec2: {
				title: "Prepare a runtime · cloud runner",
				short: "Cloud runner",
				pick: "An EC2 machine in your AWS account that keeps working when your laptop is closed.",
				time: "About 45–60 minutes"
			},
			agentcore: {
				title: "Prepare a runtime · AgentCore",
				short: "AgentCore",
				pick: "Long tasks in managed sessions on Amazon Bedrock AgentCore, through a bridge machine.",
				time: "About 60–75 minutes"
			}
		},
		fromZeroTitle: "No Multica yet?",
		fromZeroBody: "Deploy Multica v0.11.0 in your own AWS account with the CloudFormation template that ships with this app, one small step at a time. The app writes the parameter file and the commands; you run them in your own terminal with your own --profile. The app never calls AWS and holds no AWS credentials.",
		open: "Start",
		stepOf: (e, t, n) => `Step ${e} of ${t} · ${n}`,
		stages: {
			prepare: "Prepare",
			fill: "Fill in",
			deploy: "Deploy",
			live: "Open it",
			verify: "Verify",
			connect: "Connect"
		},
		where: {
			app: "In this app",
			terminal: "In your terminal",
			web: "In the Multica web app",
			console: "In the AWS console",
			dns: "At your DNS provider"
		},
		blocks: {
			what: "What to do",
			run: "Copy this command",
			open: "Open this page",
			fill: "Fill in",
			check: "How to tell it worked",
			errors: "If something goes wrong",
			file: "The parameter file"
		},
		runIn: (e) => `Run in ${e}`,
		allSteps: "All steps",
		allStepsTitle: "All steps: jump to any of them",
		cleanupItem: "Clean up (any time)",
		back: "Back",
		next: "Next",
		finish: "Finish",
		close: "Close the wizard (your progress is kept)",
		markDone: "I’ve done this step",
		doneElsewhere: (e) => `Done already (in “${e}”). You can check it again.`,
		fixFirst: (e) => `To go on, fill in: ${e.join(", ")}.`,
		stillStuck: "Still stuck: copy the terminal output and send it to your ops team or support.",
		download: "Download",
		copyFile: "Copy the content",
		resumeTitle: (e, t) => `Last time you got to step ${e}: ${t}.`,
		resume: "Continue",
		restart: "Start over",
		restartNote: "Start over clears this flow only. The shared first steps (tools, profile, account) stay done.",
		savedNote: "Your progress is kept on this computer only: the step you are on and the values you typed. No token, PAT, sign-in code or key is ever asked for or kept.",
		armWarning: "This looks like an ARM (Graviton) type. These templates use x86_64 images, so EC2 refuses to launch it and the stack rolls back. Pick an x86_64 type such as t3 or m6i.",
		noWafAccept: "I know: without AllowedCidrs anyone on the internet can open the sign-in page.",
		entryHttps: "Public HTTPS (default, nothing to fill in)",
		entryAlb: "Internal load balancer",
		finishTitle: "Done",
		finishMultica: "Multica is running. Fill the connect form with these three values, check them, then sign in in the browser.",
		finishRuntime: (e) => `Next the app waits for the runtime to show up in Multica as “Claude (${e})”.`,
		fill: "Fill in the connect form",
		backToAgents: "Back to Agents",
		urlLabel: "Multica address",
		webLabel: "Web address",
		workspaceLabel: "Workspace ID",
		privateLimit: "Private mode is for trying Multica on this computer. Only a computer with the two port forwards open can reach it: this app syncs only while they are open, and cloud runtimes (an EC2 runner, the AgentCore bridge) cannot connect at all. A daemon on this same computer works through the tunnel. To use cloud runtimes or share with teammates, choose public mode; with the WAF allowlist on, add each runtime’s NAT IP to AllowedCidrs (this stack’s own is the NatPublicIp output).",
		loopbackNote: "The connected Multica address is a loopback address (127.0.0.1 or localhost): only this computer can reach it, so a runtime in the cloud never could. Set up Multica in public mode first, then come back.",
		publicFirst: "Set up Multica · public",
		agentcoreUnsupported: "Pilot limits: an agent on this runtime uses only its instructions and its model. The model must be on the deployment’s allow-list, or the task fails and says which models this runtime allows. MCP, skills and custom_env aren’t supported yet.",
		creates: {
			private: [
				"One stack, multica-<name>: a new VPC, one EC2 instance in a private subnet and a NAT gateway for its outbound HTTPS. Multica v0.11.0 runs on it in Docker Compose (Postgres, the API on 8080, the web app on 3000).",
				"No inbound port at all: you reach it only through SSM port forwarding. The Postgres password and JWT_SECRET are generated in Secrets Manager.",
				"The NAT gateway bills by the hour: clean up when you no longer use it. Data is on its own encrypted volume, snapshotted when you delete the stack."
			],
			public: [
				"Everything of the private setup: one stack multica-<name>, a new VPC, one EC2 instance in a private subnet, a NAT gateway, the secrets in Secrets Manager.",
				"Plus an internet-facing HTTPS load balancer (ALB) with your ACM certificate; port 80 only redirects. The instance accepts the load balancer only. Optionally an AWS WAF allowlist.",
				"The load balancer and the NAT gateway bill by the hour: clean up when you no longer use them."
			],
			ec2: [
				"One EC2 machine in your account that runs the Multica daemon and Claude Code. No inbound port, no public IP.",
				"Its role may only read the owner PAT secret, call the one Bedrock model you choose, write its own logs and read its install bundle.",
				"Billed while the machine is on, plus model calls. Full guide: ec2-runner/README.md and agentcore-bridge/DEPLOY.md in the copied folder."
			],
			agentcore: [
				"An AgentCore Runtime (Claude Code on Bedrock, the one model you choose) and a bridge EC2 machine that keeps the Multica daemon and its token out of AgentCore.",
				"No inbound port, no public IP. If Multica sits behind an internal load balancer, the asx-addon template is a reference for its side.",
				"Billed per AgentCore session use, plus the bridge machine and model calls. Full guide: agentcore-bridge/DEPLOY.md in the copied folder."
			]
		},
		problems: {
			missing: "Needed.",
			invalid: "This doesn’t match what the template accepts.",
			loopback: "A loopback address exists only on the computer itself (for example an SSM port forward), so the runtime machine can never reach it. Use the HTTPS address of a control plane in public mode, or an internal load balancer.",
			name: "Use 3–31 lowercase letters, digits or hyphens, starting with a letter.",
			email: "Enter an email address.",
			lowercase: "Use lowercase: capital letters are refused by the template and the script.",
			region: "For example us-west-2.",
			profile: "Letters, digits and . _ + - only.",
			domain: "A hostname such as multica.example.com, without https:// or a path.",
			certificate: "An ACM certificate ARN: arn:aws:acm:<region>:<account>:certificate/<id>.",
			certificateRegion: "The certificate must be in the Region you chose in “Choose a profile and Region”.",
			cidr: "IPv4 CIDRs such as 203.0.113.0/24, separated by commas.",
			smtpHost: "A hostname.",
			smtpUsername: "No spaces or quotes.",
			secretArn: "A Secrets Manager secret ARN.",
			instanceType: "An instance type such as t3.medium: family, generation, a dot, then the size.",
			account: "12 digits.",
			instanceId: "An instance id such as i-0123456789ab.",
			uuid: "A UUID such as 00000000-0000-4000-8000-000000000000.",
			noWaf: "Tick the box to go on without an allowlist."
		},
		fields: {
			profile: {
				label: "Your AWS CLI profile",
				help: "A profile in your own ~/.aws/config. Only used to write the commands; the app doesn’t read that file."
			},
			region: {
				label: "Region",
				help: "Where everything is created, for example us-west-2."
			},
			account: {
				label: "AWS account id (optional)",
				help: "12 digits, to compare with what get-caller-identity prints."
			},
			deploymentName: {
				label: "DeploymentName",
				help: "Lowercase letters, digits and hyphens, 3–31 characters. The stack is multica-<name>."
			},
			adminEmail: {
				label: "AdminEmail",
				help: "The only email that may sign up and create a workspace. Lowercase only: an address with capital letters is refused."
			},
			instanceType: {
				label: "InstanceType",
				help: "For example t3.medium. Must be x86_64 (the template uses Ubuntu 24.04 amd64); it runs three containers, so take at least 4 GiB of memory. Types that need a Dedicated Host (mac*.metal and the like) pass this check, but deploying them fails."
			},
			domainName: {
				label: "DomainName",
				help: "The hostname people open, for example multica.example.com. Use a domain whose DNS you can change."
			},
			certificateArn: {
				label: "CertificateArn",
				help: "An issued ACM certificate in the Region you chose that covers DomainName."
			},
			allowedCidrs: {
				label: "AllowedCidrs (recommended)",
				help: "IPv4 CIDRs allowed through WAF, separated by commas. Empty = no WAF. A cloud runtime later needs its NAT IP here too."
			},
			noWafOk: {
				label: "No allowlist",
				help: "Only when you can’t list your addresses."
			},
			smtpHost: {
				label: "SmtpHost",
				help: "Leave empty to skip: the sign-in code then goes to the backend log only."
			},
			smtpPort: {
				label: "SmtpPort",
				help: "587 for STARTTLS."
			},
			smtpUsername: {
				label: "SmtpUsername",
				help: "Not kept on this computer between visits."
			},
			smtpFromEmail: {
				label: "SmtpFromEmail",
				help: "The sender address."
			},
			smtpPasswordSecretArn: {
				label: "SmtpPasswordSecretArn",
				help: "The ARN of a Secrets Manager secret that holds the SMTP password. Never the password itself."
			},
			instanceId: {
				label: "Instance id",
				help: "Paste what the command printed (i-…). The next steps’ commands use it."
			},
			workspaceId: {
				label: "Workspace ID",
				help: "A UUID, in the workspace settings in Multica (not the short name in the web address)."
			},
			multicaServerUrl: {
				label: "Multica address seen from the subnet",
				help: "Not 127.0.0.1 or localhost. A control plane in public mode: https://<DomainName>. An internal load balancer: http://<its DNS name>."
			},
			sharedWith: {
				label: "Share with (Multica user ids)",
				help: "Comma-separated user ids, or none to keep it to the owner account."
			},
			purpose: {
				label: "Purpose",
				help: "For example main. Part of the device name."
			},
			ownerTag: {
				label: "Owner tag",
				help: "Put on every stack, so you can tell whose it is."
			},
			rDeploymentName: {
				label: "Deployment name",
				help: "Lower-case letters, digits and -, up to 20. Part of the device name."
			},
			modelId: {
				label: "Bedrock inference profile",
				help: "The one model the runtime may call, for example a cross-region Claude profile."
			},
			foundationModelId: {
				label: "Foundation model",
				help: "The model behind that profile. Both ids are on the inference profile’s page in the Bedrock console."
			},
			vpcId: {
				label: "VPC id",
				help: "vpc-…"
			},
			subnetId: {
				label: "Private subnet id",
				help: "subnet-… with a route 0.0.0.0/0 to a NAT gateway. No public IP is assigned."
			},
			vpcDnsCidr: {
				label: "VPC DNS resolver",
				help: "The VPC CIDR base + 2, as /32 (for example 10.0.0.2/32). Not sure? The read-only check later prints the right value."
			},
			entry: {
				label: "How the machine reaches Multica",
				help: "Public HTTPS needs no rule on the Multica side."
			},
			apiSgId: {
				label: "Multica-side security group",
				help: "sg-… in front of the Multica API."
			},
			apiPort: {
				label: "Multica API port",
				help: "Its listener port, usually 80."
			},
			rInstanceType: {
				label: "Instance type",
				help: "For example t3.medium. Must be x86_64 (the Multica CLI and Claude Code used here are linux x86_64); tasks run on this machine, so take at least 2 GiB of memory, more for heavy builds. Types that need a Dedicated Host (mac*.metal and the like) pass this check, but deploying them fails."
			},
			bridgeInstanceType: {
				label: "Bridge instance type",
				help: "For example t3.small. Must be x86_64; the bridge only relays, so t3.small (2 GiB) is enough. Types that need a Dedicated Host (mac*.metal and the like) pass this check, but deploying them fails."
			},
			rRegion: {
				label: "Region",
				help: "Bedrock must be available there (and AgentCore, for an AgentCore runtime)."
			},
			rAccount: {
				label: "AWS account id",
				help: "12 digits. The script stops if the profile is signed in to another account."
			},
			patSecretArn: {
				label: "Secret ARN (optional)",
				help: "What b3 printed. The script already keeps it in its state file; paste it to keep it in my-deploy.json too, then save the file again."
			}
		},
		cmd: {
			versions: "Check the tools",
			ssoLogin: "With AWS SSO: sign in",
			whoami: "Which account this profile is in",
			listCertificates: "Issued certificates in this Region (read-only)",
			getFiles: "Copy the files out of the app folder",
			deploy: "Deploy",
			verify: "Verify",
			instanceId: "The instance id",
			forwardWeb: "Terminal 1: the web app on 127.0.0.1:3000",
			forwardApi: "Terminal 2: the API on 127.0.0.1:8080",
			dnsTarget: "The load balancer’s DNS name",
			loginCode: "Terminal 3: a shell on the instance",
			loginCodeOnHost: "Then, in that shell, the sign-in code",
			describeSubnets: "Subnets of this VPC (read-only)",
			check: "Read-only check",
			a: "Artifact bucket",
			b3: "Store the owner PAT",
			b: "The AgentCore Runtime",
			c: "The machine",
			net: "Network access",
			cleanup: "Clean up",
			deployAll: "For experienced users: run every writing step in one go (a, b3, b, c, then net). Each write still waits for yes. Use one way or the other."
		},
		links: {
			awsCli: "AWS CLI v2: install page ↗",
			ssmPlugin: "Session Manager plugin: install page ↗",
			acm: "ACM certificates in this Region ↗",
			secrets: "Secrets Manager in this Region ↗",
			createStack: "Or in the console: create the stack by hand ↗",
			models: "Bedrock inference profiles in this Region ↗",
			subnets: "VPC subnets in this Region ↗",
			stacks: "CloudFormation stacks in this Region ↗"
		},
		steps: {
			what: {
				title: "What gets created",
				what: "Sample code for demonstration and evaluation only, not for production use. Read what this flow creates in your account and what it costs, then go on.",
				check: "Nothing to run here.",
				errors: ["Not the right flow: close this and pick another one."]
			},
			c1: {
				title: "Install the command-line tools",
				what: "You need the AWS CLI v2, Python 3 and curl. Install what is missing from the pages below, then check.",
				check: "aws --version shows aws-cli/2.; every other command prints a version.",
				errors: ["aws: command not found: open a new terminal, or add it to PATH as the install page says.", "It shows aws-cli/1.: install v2."]
			},
			c2: {
				title: "Choose a profile and Region",
				what: "The AWS CLI profile you deploy with, and the Region everything goes to. With AWS SSO, sign in first.",
				check: "The sign-in page says you’re signed in; the terminal shows no error.",
				errors: ["The config profile (…) could not be found: the name is misspelled or not in ~/.aws/config yet. The app doesn’t read that file; check it yourself."]
			},
			c3: {
				title: "Check which account",
				what: "Make sure this profile points at the account you mean, before anything is created.",
				check: "It prints Account and Arn: the account you mean, and not a production account.",
				errors: ["ExpiredToken: sign in again (aws sso login).", "The wrong account: go back and choose another profile."]
			},
			mName: {
				title: "Name it, add the admin email",
				what: "The stack is named after the deployment. The admin email is the only one that may sign up.",
				check: "Both fields pass.",
				errors: ["An email with capital letters is refused by the template and the script: type it in lowercase."]
			},
			mDomain: {
				title: "Your domain",
				what: "The hostname people will open. You point its DNS at the load balancer after deploying.",
				check: "The field passes.",
				errors: ["https:// or a path in it: type the hostname only."]
			},
			mCert: {
				title: "Pick the certificate",
				what: "An issued ACM certificate for that domain, in the same Region. Find it in the console or with the read-only command.",
				check: "Its status is Issued and it covers your domain.",
				errors: ["Another Region: request or import the certificate in the Region you chose.", "PENDING_VALIDATION: finish its DNS validation first."]
			},
			mCidrs: {
				title: "Limit who can reach it (recommended)",
				what: "With an allowlist a WAF lets only those addresses through. Without one anyone can open the sign-in page (Multica’s own sign-in still applies).",
				check: "The field passes, or you ticked the box below.",
				errors: ["A cloud runtime later: its NAT gateway’s public IP must be on this list too (“Network access” in that flow says so)."]
			},
			mSmtp: {
				title: "Email for sign-in codes (optional)",
				what: "Multica signs you in with a code by email. Leave it all empty to skip: the code is then read from the backend log over Session Manager.",
				check: "The fields pass, or SmtpHost is empty.",
				errors: ["Skipped: the first sign-in step shows how to read the code from the log (needs the Session Manager plugin).", "Set it up before you invite teammates: they can’t read the server log."]
			},
			mSize: {
				title: "Choose the machine size",
				what: "Type the instance type.",
				check: "The field passes.",
				errors: ["Wrong format: for example t3.medium.", "A type the Region doesn’t offer, or one that needs a Dedicated Host (mac*.metal), passes here but fails at the deploy step: clean up, then deploy again with another type."]
			},
			mFiles: {
				title: "Get the deployment files",
				what: "The template and the script ship with this app. Copy them out of the app folder, so an app update never touches your files.",
				check: "ls shows template.yaml and multica-cp.sh.",
				errors: ["No such file or directory: the app is older than 0.4.7 (no deploy/ folder yet); update the app first."]
			},
			mParams: {
				title: "Save the parameter file",
				what: "Save it as multica-params.json in ~/multica-control-plane.",
				check: "The file holds your values, including ExposureMode.",
				errors: ["It went to Downloads: mv ~/Downloads/multica-params.json ~/multica-control-plane/"]
			},
			mDeploy: {
				title: "Deploy",
				what: "The script shows the account and the parameters again, and waits for you to type yes before it creates anything.",
				check: "It ends with the Outputs table (InstanceId, WebUrl). About 10 minutes.",
				errors: ["ROLLBACK_COMPLETE or …_FAILED: the script prints the command to see the events; read why, clean up, then deploy again.", "AccessDenied: the profile lacks a permission (CloudFormation, EC2/VPC, IAM, Secrets Manager; public mode also Elastic Load Balancing and WAF)."]
			},
			mDnsPoint: {
				title: "Point your domain at the load balancer",
				what: "Look up the load balancer’s DNS name, then add a CNAME for your domain to it at your DNS provider (or an alias record in Route 53).",
				check: "Your DNS provider saved the record.",
				errors: ["A CNAME can’t be on the root domain: use a subdomain, or a Route 53 alias."]
			},
			mDnsWait: {
				title: "Wait for DNS",
				what: "The new record takes a few minutes, sometimes longer, to reach everyone.",
				check: "https://<your domain> opens Multica’s sign-in page with a valid certificate (from an address on your allowlist).",
				errors: ["The old answer still: a DNS cache; wait a few minutes and try again."]
			},
			mVerify: {
				title: "Wait for the install and verify",
				what: "Checks the machine and Multica on it, and signs in once as AdminEmail. If the machine is still installing, it waits up to 20 minutes.",
				check: "The last line is “all checks passed”.",
				errors: ["bootstrap not finished: wait a few minutes and run it again."],
				errorsByFlow: {
					private: ["install the AWS Session Manager plugin first: go back to “Install the command-line tools”."],
					public: ["GET https://… (DNS not pointed yet, certificate mismatch, or your IP is outside AllowedCidrs): check those three in turn."]
				}
			},
			mInstanceId: {
				title: "Look up the instance id",
				what: "Run the command and paste what it prints. The next steps’ commands then carry it.",
				check: "It prints a string starting with i-.",
				errors: ["Empty: the stack name is wrong, or the deploy isn’t finished."]
			},
			mForward: {
				title: "Open two port forwards",
				what: "Run each command in its own terminal and leave both open while you use Multica.",
				check: "Both say “Waiting for connections...”; http://127.0.0.1:3000 shows Multica’s sign-in page.",
				errors: ["Port 3000 is already in use: another program has that port; close it first.", "TargetNotConnected: the machine isn’t ready; go back to “Wait for the install and verify”."]
			},
			mLogin: {
				title: "Sign in to Multica for the first time",
				what: "Open the web address, ask for a code for AdminEmail and sign in, then create a workspace. With SMTP the code is in your mailbox; without it, read it from the log with the commands below.",
				check: "You are signed in and have a workspace.",
				errors: ["No code shown: take the last line only; a code is valid for 10 minutes, ask for a new one if it expired.", "The page shows 403: your IP is not on the allowlist."]
			},
			mWorkspace: {
				title: "Copy the Workspace ID",
				what: "In Multica’s workspace settings, copy the Workspace ID and paste it here.",
				check: "The field passes. Next: the connect form gets the two addresses and this id.",
				errors: ["Use 127.0.0.1, not localhost: the two are different origins and the sign-in fails."]
			},
			rOwner: {
				title: "A dedicated runtime owner account",
				what: "In Multica, invite a low-privilege member that owns only this runtime, sign in as it and create a PAT (mul_…). Don’t paste it anywhere yet: “Store the owner PAT” asks for it in your terminal, hidden.",
				check: "You hold that account’s PAT.",
				errors: ["A person’s account or an admin: use a dedicated member instead.", "The app has no field for a PAT: never paste it into the app."]
			},
			rMultica: {
				title: "Which Multica it connects to",
				what: "Prefilled with the current connection. The machine must reach this address on its own.",
				check: "Both fields pass.",
				errors: ["A loopback address: only this computer can reach it (see “What gets created”)."]
			},
			rShare: {
				title: "Share it with",
				what: "Multica members who may use this runtime besides its owner account.",
				check: "The field passes.",
				errors: ["Not sure yet: keep none and share later in Multica."]
			},
			rNames: {
				title: "Name it",
				what: "The device name is made from these; Multica shows the runtime with it.",
				check: "The fields pass.",
				errors: ["Over 20 characters or a capital letter: the template refuses it."]
			},
			rModel: {
				title: "Choose the model",
				what: "The one Bedrock model this runtime may call: its inference profile and the foundation model behind it.",
				check: "Both fields pass.",
				errors: ["Not sure what to type: both ids are on the inference profile’s page in the Bedrock console."]
			},
			rNetwork: {
				title: "Choose the network",
				what: "A VPC and a private subnet with a NAT route. List the subnets with the read-only command or in the console.",
				check: "The fields pass.",
				errors: ["Not sure about the DNS resolver: type the VPC CIDR base + 2; the read-only check tells you the right value."]
			},
			rEntry: {
				title: "How it reaches Multica",
				what: "Over public HTTPS (a control plane in public mode) there is nothing to fill in. Through an internal load balancer, give its security group and port.",
				check: "The fields pass.",
				errors: ["Not sure: public HTTPS is right for a control plane from “No Multica yet?” in public mode."]
			},
			rSize: {
				title: "Choose the machine size",
				what: "Type the instance type.",
				check: "The field passes.",
				errors: ["Wrong format: for example t3.medium."],
				errorsByFlow: {
					ec2: ["A type the Region doesn’t offer, or one that needs a Dedicated Host (mac*.metal), passes here but fails at “Create the runner machine”: delete that stack, then run it again with another type."],
					agentcore: ["A type the Region doesn’t offer, or one that needs a Dedicated Host (mac*.metal), passes here but fails at “Create the bridge machine”: delete that stack, then run it again with another type."]
				}
			},
			rFiles: {
				title: "Get the files, save the parameter file",
				what: "Copy the templates and scripts out of the app folder into ~/agent-space-deploy, then save the parameter file there as my-deploy.json. It holds no secret.",
				check: "ls shows the copied folders and my-deploy.json.",
				errors: ["No such file or directory: the app is older than 0.4.7; update it first.", "It went to Downloads: mv ~/Downloads/my-deploy.json ~/agent-space-deploy/"]
			},
			rCheck: {
				title: "Read-only check",
				what: "Before anything is created: the account, the subnet’s NAT route, the VPC DNS resolver, the Multica-side security group and the model’s regions.",
				check: "The right account; a route 0.0.0.0/0 to nat-…; no “WARN: VPC_DNS_CIDR should be …”.",
				errors: ["That WARN: go back to “Choose the network”, type the value it gives and save the file again.", "A loopback address: go back to “Which Multica it connects to”."]
			},
			rA: {
				title: "Create the artifact bucket",
				what: "A private, versioned bucket for the install bundle (EC2 user data holds only 16 KB). Asks for yes before each write.",
				check: "It prints the bucket and the version ids.",
				errors: ["A placeholder <…> in the file: fill that field and save the file again."]
			},
			rB3: {
				title: "Store the owner PAT",
				what: "Paste the PAT from “A dedicated runtime owner account” when asked; it isn’t shown and goes only into Secrets Manager.",
				check: "It prints the secret ARN.",
				errors: ["The bucket isn’t there yet: the script stops and says to run a first."]
			},
			rB: {
				title: "Create the AgentCore Runtime",
				what: "The execution role (it may only call your one model) and the Runtime.",
				check: "It ends with “runtime … READY”.",
				errors: ["The Region has no AgentCore: start over in a Region that has it."]
			},
			rC: {
				title: "Create the machine",
				what: "One EC2 machine with no inbound port and no public IP. At boot it installs everything and starts the daemon; then the runtime is shared with the members you listed.",
				check: "CREATE_COMPLETE, with the instance and its security group. About 10–25 minutes.",
				errors: ["A rollback: the bootstrap log is kept (verify shows it); delete the failed stack before running c again."]
			},
			rNet: {
				title: "Network access",
				what: "Over public HTTPS it prints the NAT gateway’s public IP: if Multica has a WAF allowlist, add that /32 to AllowedCidrs in ~/multica-control-plane/multica-params.json and run that deploy again. Through an internal load balancer it prints one inbound rule for you to review and add.",
				check: "Nothing to add, or the rule / the IP is added.",
				errors: ["Added more than 10 minutes after the machine booted: the daemon stopped retrying; reboot the instance once with the command net prints."]
			},
			rVerify: {
				title: "Verify",
				what: "Reads the instance status and the bootstrap, share and daemon logs.",
				check: "“bootstrap done”, and “shared runtime …” or “nothing to change”.",
				errors: ["The daemon keeps getting 401: the PAT is wrong; store it again with b3.", "Share fails with 403: the PAT isn’t the runtime owner’s."]
			}
		},
		titles: {
			rC: (e) => `Create the ${e} machine`,
			machine: {
				ec2: "runner",
				agentcore: "bridge"
			}
		},
		cleanupTitle: "Clean up (any time)",
		cleanupWhat: {
			multica: "Deletes only the stack this script created. It lists every resource first and waits for yes. The data volume’s snapshot stays until you delete it.",
			runtime: "Lists every stack this script created, the resources in each, and what stays for you to handle (bucket, log groups, secret, rules you added); deletes after yes. Revoke the PAT in Multica."
		},
		launchChecklist: {
			title: "Before you use it",
			common: [
				"aws sts get-caller-identity shows the account you meant.",
				"The stack is CREATE_COMPLETE and verify reports all checks passed.",
				"You signed in as AdminEmail and created the workspace.",
				"You know where the data is: the data volume, and its snapshot after deleting the stack.",
				"You know how to stop: cleanup lists what it deletes and asks for yes. The NAT gateway (and in public mode the load balancer) bill by the hour, so clean up what you no longer use."
			],
			public: [
				"DNS for DomainName points at the load balancer and the certificate is ISSUED.",
				"SMTP is set up before you invite anyone; invited people can’t read the server log.",
				"AllowedCidrs is set, or you accept the risk of a login page open to the internet."
			]
		},
		securityChecklist: {
			title: "Security self-check",
			common: [
				"The instance is in a private subnet with no public IP (verify checks it).",
				"IMDSv2 is required on the instance.",
				"No secret is in the parameter file, UserData or the template; the Postgres password and JWT_SECRET are in Secrets Manager.",
				"Only AdminEmail can sign up (ALLOW_SIGNUP=false) and create workspaces.",
				"You deploy with a least-privilege profile, not long-lived root or admin keys. It needs CloudFormation, EC2/VPC, IAM (roles, CAPABILITY_IAM), Secrets Manager, and in public mode Elastic Load Balancing and WAF; verify also needs SSM SendCommand, GetCommandInvocation and StartSession.",
				"Session Manager access is limited to the people who operate this instance. verify signs in on the instance itself and sends back only LOGIN_OK or LOGIN_FAIL, so the login code and the session token never enter SSM’s command output history. A code is valid for 10 minutes and only once."
			],
			public: [
				"The load balancer listens on 443 with your certificate; port 80 only redirects (verify checks it).",
				"The instance security group accepts the load balancer security group only, on 3000 and 8080.",
				"WAF allowlist on, or the risk written down and accepted.",
				"You watch Multica releases and update the pinned images when a security fix ships."
			]
		},
		allCommands: "Every command of this flow"
	}
}, vt = {
	en: _t,
	"zh-CN": {
		brandTagline: "把活儿派出去，结果自己跑回来",
		you: "你",
		nav: {
			label: "Agent Farm 页面",
			desk: "任务台",
			agents: "Agents"
		},
		status: {
			handing_off: {
				label: "正在交出",
				meaning: "本地已记账，正在 Multica 建 issue、指派。",
				next: "不用你做什么，会自动继续。"
			},
			queued: {
				label: "排队中",
				meaning: "agent 已收到，等运行时接手。",
				next: "暂时不用管；等太久会提示你。"
			},
			running: {
				label: "运行中",
				meaning: "运行时正在做。",
				next: "不用你做什么，会自动继续。"
			},
			retrying: {
				label: "自动重试中",
				meaning: "上次没完成，Multica 正在重试。",
				next: "不用你做什么，Multica 会自己重试。"
			},
			stalled: {
				label: "失联",
				meaning: "运行时不在线，任务停在半路。",
				next: "你来决定：等待、取消或重跑。"
			},
			needs_confirm: {
				label: "待你确认",
				meaning: "结论已回，归属已核对，看过再确认。",
				next: "看结果，确认后接回。"
			},
			resumed: {
				label: "已接回",
				meaning: "已确认，记为已接回，只记一次。",
				next: "不需要再做什么。"
			},
			failed: {
				label: "失败",
				meaning: "重试用完，或 agent 报告失败。",
				next: "看原因：重跑、换 agent，或放弃。"
			},
			cancelled: {
				label: "已取消",
				meaning: "任务已被取消。Multica 里的 issue 仍显示 todo：这是 Multica 本身的行为（取消只停这次执行，不改 issue），App 也从不改 issue 状态。以这里的卡片为准。",
				next: "还需要的话可以重跑。"
			},
			abandoned: {
				label: "已放弃",
				meaning: "结论回来了，你选了放弃、不接回。这只是本机上的标记，Multica 里没有任何改动。",
				next: "不再等你处理。还需要这份工作的话，交一个新任务。"
			},
			unreachable: {
				label: "连不上",
				meaning: "App 现在读不到 Multica；不显示旧数据冒充现状。",
				next: "检查连接，或重新登录。"
			}
		},
		attempt: (e, t) => t ? `第 ${e}/${t} 次` : `第 ${e} 次`,
		retryingMeaning: (e) => `上次没完成，Multica 正在重试（共 ${e} 次）。`,
		queuedLong: (e) => `已经排队 ${e}。看看这个 agent 的运行时在不在线。`,
		meaningLabel: "这意味着",
		confirmMeaning: {
			commit_unverified: "结论已回，归属已核对；agent 报了一个提交号，App 没有核对，请先看一眼再确认。",
			files_verified: "agent 交回了文件，已下载，大小和 sha256 都和声明的一致，请你看一下再确认。",
			artifact_pending: "结论已回，产出文件还在下载，下载好了再确认。",
			artifact_rejected: "agent 交回的文件里有没通过核对的，已拒收。请看「产出文件」里的原因再决定。",
			text_only: "agent 交回了文字结论，没有文件或提交，请你看一下正文再决定。",
			no_structured_result: "agent 没有按格式交回结论，请你看一下正文再决定。",
			feedback_round_stale_attempt_id: "按你的意见跑的这一轮已经完成，但它的结论行写的是上一轮的执行 id。文件没有自动核对和下载：请看一下它的回复（文件到 Multica 里看）再决定。"
		},
		sync: {
			last: (e) => `上次同步 ${e}`,
			never: "还没同步过",
			secondsAgo: (e) => e < 5 ? "刚刚" : `${e} 秒前`,
			every: "每",
			label: "同步频次",
			choices: {
				10: "10 秒",
				30: "30 秒",
				60: "1 分钟",
				300: "5 分钟"
			},
			now: "立即同步",
			syncing: "同步中…",
			hint: "间隔越短越及时。后台在跑时，页面关着也按这个频次同步，任务需要你时响铃（要先批准通知）；后台没在跑时，每 3 分钟静默补同步一次，不响铃。",
			saved: (e) => `之后每 ${e}同步一次。`
		},
		dismissedTag: "不再处理",
		yourCall: "等你决定",
		decideEyebrow: (e) => `${e} · 等你决定`,
		launchedApp: "从 App 页面发起",
		launchedBot: (e) => `由 Bot「${e}」发起`,
		dismissedNext: "你选了不再处理，它不再等你。需要的话还可以重跑。",
		collab: {
			meaning: (e, t) => `${e} 已交付一轮，${t} 正在处理，等它结束再定结论。`,
			next: (e, t) => `不用你做什么，会自动继续；结论只认 ${e} 的。要停下 ${t}，等它结束，或在 Multica 里停掉它。`,
			someone: "另一个 agent"
		},
		resumedMeaning: {
			page: "你在这里确认了，记为已接回，只记一次。App 不会替你继续任何步骤。",
			bot: "Bot 确认后，把它自己那一步接着做了一次。",
			botPending: (e) => `你在这里确认了。App 会叫醒 ${e}，让它把自己那一步接着做一次；它接手后这里会更新。如果 App 没有叫醒它的权限（见「集成状态」），请到它的对话里让它继续。`,
			botDone: (e) => `你在这里确认后，${e} 已接手，把它自己那一步接着做了一次。`
		},
		assignRetrying: (e) => `${e}App 每次同步都会再试；连续 5 次没成功（或超过 30 分钟）就转为失败，由你决定。`,
		assignRetryingNext: "先不用管。一直不成功会转为「失败」，等你决定。",
		launchBlocked: "先连上 Multica：App 连接着才能交新任务。",
		rerunBlocked: "另一个 agent 还在处理这个 issue，现在不能重跑：重跑会开新一轮，把它正在处理的这一轮替掉。先等协作结束，或者交一个新任务。",
		nextLabel: "下一步",
		stage: {
			handing_off: "交出中",
			running: "运行中",
			needs_confirm: "待你确认",
			resumed: "已接回",
			ended: "已结束",
			unknown: "暂时看不到"
		},
		desk: {
			label: "任务台",
			summary: (e, t) => [
				e.handing ? `交出中 ${e.handing}` : "",
				`运行中 ${e.running}`,
				e.unknown ? `暂时看不到 ${e.unknown}` : "",
				`等你处理 ${t}`
			].filter(Boolean).join(" · "),
			columnEmpty: "暂无",
			columnCount: (e, t) => `${e}：${t}`
		},
		needs: {
			title: "等你处理",
			empty: "现在没有需要你做的事。",
			more: (e) => `还有 ${e} 条`,
			lastSync: (e) => `最近同步 ${e}`,
			kinds: {
				confirm_result: (e) => `「${e}」待你确认`,
				decide_stalled: (e) => `「${e}」失联`,
				decide_failed: (e) => `「${e}」失败了`,
				reconnect: () => "Multica 还没连上"
			},
			other: (e) => `「${e}」需要你处理`,
			signIn: "需要重新登录 Multica",
			portForward: "Multica 的地址在本机，现在连不上。检查端口转发（比如 SSM 会话）是否还在运行；恢复后下一次同步会自动接上。",
			stalledFor: (e, t) => `「${e}」失联 ${t}`,
			commitToCheck: (e) => `结论已回，提交号 ${e} 需要你核对。`,
			resultToCheck: "结论已回，需要你核对。"
		},
		reasons: {
			feedback_waiting: "你的意见已经发出，等 agent 开始下一轮。",
			feedback_round_running: "agent 正在按你的意见改。",
			feedback_given_up: "你不再等这条意见叫起的那一轮了。评论还留在 Multica 上，App 不再跟踪这个任务。",
			runtime_offline_task_running: "运行时不在线，任务停在半路。",
			not_configured: "连上 Multica，才能查看和交出任务。",
			not_connected: "连上 Multica，才能查看和交出任务。",
			pat_unavailable: "App 重启过，内存里的令牌已经清掉了。重新登录就能继续。",
			unauthorized: "令牌无效或已过期，请重新登录。",
			cancelled: "已被取消。",
			completed_after_cancel: "取消之后才完成，只记录、不采用。",
			superseded: "已被重跑取代。",
			launch_failed: "没能交出。",
			abandoned: "你选了放弃，不接回。"
		},
		actions: {
			confirm_result: "确认并接回",
			view_result: "查看结果",
			view: "查看",
			decide: "去决定",
			cancel: "取消",
			rerun: "重跑",
			wait: "先等等",
			sync_now: "立即同步",
			sign_in: "重新登录",
			check_connection: "检查连接",
			launch_again: "交新任务",
			open_multica: "在 Multica 中打开 ↗",
			dismiss: "不再处理",
			abandon: "放弃（不接回）",
			add_feedback: "提意见继续"
		},
		feedback: {
			title: "提意见继续",
			to: (e, t) => `发给 ${e}：在 Multica 的 ${t} 上，以你的身份发一条评论。`,
			label: "你的意见",
			help: "这个结果哪里要改。不能 @ 人：不能有 @名字，也不能有 mention 链接（App 会自己加上对这个 agent 的那一个 mention）。",
			starts: (e) => `发出后开始第 ${e} 轮。`,
			count: (e, t) => `${e} / ${t}`,
			happens: "发送之后：",
			consequences: [
				"会以你的身份在 issue 上发一条评论，并 @ 这个 agent。",
				"agent 会在同一个 issue 上、基于上一轮的结果再跑一轮，这会产生模型调用费用。",
				"这一轮的结果不能再确认，只能确认下一轮的结果。",
				"评论在这里撤不回（可以去 Multica 里删，但删了也不会停下已经开始的那一轮）。"
			],
			many: (e) => `这个 issue 上已经跑了 ${e} 次。可以考虑改为交新任务。`,
			manyShort: (e) => `已跑 ${e} 次`,
			agentcore: "这个 agent 跑在 AgentCore 上。要等 bridge 部署 launcher 0.1.5 之后，它才会照你的意见改；在那之前，它可能会把整个任务重做一遍。",
			send: "发送意见",
			cancel: "先不发",
			sent: (e) => `意见已发出，${e} 会开始下一轮。`,
			node: "你的意见",
			nodeNote: (e) => `第 ${e} 轮由你的意见发起`,
			textLabel: "你写的意见",
			textLoading: "正在从 Multica 读取你的意见…",
			textTruncated: "这里只显示了一部分，完整内容在 Multica 的 issue 里。",
			textUnavailable: "在 Multica 的 issue 评论里查看。",
			openIssue: (e) => `在 Multica 中打开 ${e}`,
			excerptLoading: "正在读取意见…",
			excerptUnavailable: "意见：在 Multica 的 issue 里查看",
			lineLabel: "按你的意见：",
			lineLoading: "正在读取…",
			lineUnavailable: "在 Multica 的 issue 里查看",
			mark: "含意见",
			markTitle: (e) => `按你的意见：${e}`,
			retired: "已被你的意见取代",
			trigger: "由你的意见发起",
			roundRunning: (e) => `第 ${e} 轮 · 按你的意见继续中`,
			roundConfirm: (e) => `第 ${e} 轮 · 待你确认`,
			round: (e) => `第 ${e} 轮`,
			on: "开",
			off: "关",
			settingHelp: "结果能不能带着意见退回去接着改。不限轮数。",
			savedOn: "已开启「提意见继续」，不限轮数。",
			savedOff: "已关闭「提意见继续」。",
			noMention: "不能 @ 人：请去掉 @名字或 mention 链接。App 会自己加上对这个 agent 的那一个 mention。"
		},
		confirm: {
			keep: "再看看",
			confirm_result: {
				title: (e) => `确认并接回「${e}」？`,
				body: (e) => `记为已接回，只记一次。App 不会替你继续任何步骤，结论和文件留在这里。${e ? `提交号 ${e} 还没和远端分支核对，请先看一眼结果。` : ""}`,
				yes: "确认并接回"
			},
			confirmBot: (e, t) => `确认后，App 会叫醒 ${e}，让它把自己那一步接着做一次，只一次（需要你已允许 App 叫醒它；否则请到它的对话里让它继续）。${t ? `提交号 ${t} 还没和远端分支核对，请先看一眼结果。` : ""}`,
			cancel: {
				title: (e) => `取消「${e}」？`,
				body: () => "App 会请 Multica 停止这次执行。停止后不会再有结果可以接回；之后还可以重跑。取消后 Multica 里的 issue 仍显示 todo：取消只停这次执行，不改 issue。以这里的卡片为准。",
				yes: "取消任务"
			},
			rerun: {
				title: (e) => `重跑「${e}」？`,
				body: () => "Multica 会再跑一次；如果当前还在跑，会先取消它。新的一次会出现在流转线末尾。",
				yes: "重跑"
			},
			rerunAfterDelivery: "这个任务已经交付过。重跑是让 agent 在同一个 Multica issue 上再跑一次，它会读到之前的记录，可能只回复「已完成」。要重做、改动或追加工作，请交一个新任务。",
			dismiss: {
				title: (e) => `不再处理「${e}」？`,
				body: () => "它会从「等你处理」里移走。这只是本机上的一个标记，不会改 Multica 里的任何记录。",
				yes: "不再处理"
			},
			dismissFeedbackWaiting: "App 不再等这条意见叫起的那一轮，也不再跟踪这个任务。你的评论还留在 issue 上；如果 Multica 之后仍然开始了那一轮，它会照常在 Multica 里跑，只是 App 不再跟进。这只是本机上的一个标记，不会改 Multica 里的任何记录。",
			abandon: {
				title: (e) => `放弃「${e}」的结论？`,
				body: () => "这份结论不会被接回，本地流程也不会从这里继续；任务会移到「已结束」。这只是本机上的一个标记，不会改 Multica 里的任何记录。",
				yes: "放弃（不接回）"
			}
		},
		guide: {
			eyebrow: "开始使用 · 第 1 步",
			title: "在 App 详情页一次性批准这几项",
			body: "App 不能自己批准。没批准之前，这个页面照样能用，只是下面这些提醒不会发生。「还没批准或还没触发」是说 App 还没用到这一项，所以还不知道你批准了没有。",
			meta: {
				who: "你，在 Kiro Crew 的 App 详情页",
				confirm: "需要：每一项在那里批准一次"
			},
			items: {
				bot_dashboard: {
					title: "成员记录",
					body: "把任务进展写到交出它的 Bot 的仪表盘上。"
				},
				notifications: {
					title: "通知",
					body: "任务需要你时响铃，点开直接到这个任务。"
				},
				bot_wake: {
					title: "唤醒 Bot",
					body: "结果回来、任务停住或失败时，叫醒交出它的 Bot，只传任务引用。还要勾选允许叫醒哪些 Bot。"
				},
				crew_bots: {
					title: "读取你的 Bot",
					body: "列出你在 Kiro Crew 里的 Bot，这个 App 才能显示它们、打开它们的对话。"
				}
			},
			titleMissing: "还缺这几项批准",
			bodyMissing: "到 App 详情页批准下面这几项。其他的要么已经好了，要么还没用到。",
			botHint: "至少有一个交出过任务的 Bot，还没在详情页的「Bots this app can reach」（这个 App 能唤醒的 Bot）里勾选。",
			lastTried: (e) => `最近一次用到：${e}`,
			statusTitle: "集成状态",
			statusHint: "这些在 App 详情页批准。每一项的状态是 App 最近一次实际用到它时的结果。",
			lastError: (e, t, n) => `最近一次出错：${e}失败（${t}），${n}。下次顺利跑完会自动清除。`,
			errorSteps: {
				push_all: "更新 Bot 仪表盘",
				follow_up: "响铃或叫醒 Bot",
				refresh_crew_bots: "读取 Bot 列表",
				run: "通知旁路",
				request_loop: "处理 Bot 请求"
			},
			other: (e) => `权限：${e}`,
			status: {
				ok: "已批准",
				not_approved: "还没批准",
				bot_not_selected: "有 Bot 还没勾选",
				rate_limited: "被限流，稍后再试",
				error: "上次失败了",
				unknown: "还没批准或还没触发",
				unavailable: "这里用不了"
			},
			open: "打开 App 详情页",
			dismiss: "知道了",
			afterConnect: (e) => `连上之后还要在 App 详情页批准 ${e} 项（可以稍后）。`
		},
		toasts: {
			taskNotFound: "看板上没有这个任务，可能属于另一个工作区。",
			confirmed: "已记为接回。",
			confirmedBot: (e) => `已接回，正在叫醒 ${e} 接着做。`,
			cancelRequested: "已请求取消。Multica 确认停止后，状态会变。",
			rerunStarted: "已开始重跑。",
			dismissed: "好的，它不再等你处理。",
			abandoned: "已放弃，这份结论不会被接回。",
			waiting: "保持原样。它会留在「等你处理」里，状态有变化时更新。",
			synced: "已同步。",
			connected: (e) => `已连接，${e}。`,
			webUrlSaved: (e) => `Multica 链接改为打开 ${e}。`,
			disconnected: "已断开，本机的令牌已删除。记得在 Multica 里吊销它。",
			resultBack: (e) => `「${e}」的结论回来了。核对后再接回。`
		},
		flow: {
			label: (e) => `${e} 的流转`,
			nodes: {
				local: "本地记账",
				issue: "Multica issue",
				dispatch: "派发",
				run: "运行",
				conclusion: "结论",
				resume: "接回"
			},
			kinds: {
				local: "本地",
				issue: "Multica",
				dispatch: "派发",
				run: "运行",
				conclusion: "结论",
				resume: "接回",
				feedback: "你的意见"
			},
			states: {
				done: "完成",
				active: "进行中",
				waiting: "还没到",
				running: "运行中",
				completed: "完成",
				failed: "失败",
				stalled: "失联",
				cancelled: "已取消",
				skipped: "跳过"
			},
			current: "当前",
			yourTurn: "等你",
			yourTurnTitle: "等你确认",
			yourTurnDetail: "这一步在等你：看完上面的结果，点「确认并接回」，只记一次；由 Bot 交出的任务，确认后 App 会叫醒它接着做。",
			before: (e) => `前面还有 ${e} 步`,
			retrying: "重试中",
			broken: "连接中断",
			retry: "重试",
			hint: "点任一步，详情显示在下面。方向键在各步之间移动，Esc 关闭详情。",
			runsHidden: "Multica 连不上，运行记录暂时不显示",
			detailEmpty: "点上面任一步，这里显示它的详情。",
			lanes: {
				crew: {
					label: "你的 Kiro Crew",
					hint: "本地步骤从这里交出，也在这里接着走"
				},
				multica: {
					label: "Multica",
					hint: "任务、指派和结论的权威记录"
				},
				runtime: {
					label: "运行时",
					hint: "真正干活的那台机器"
				},
				collab: {
					label: "其他 agent",
					hint: "同一个 issue 上别的 Multica agent：被评论叫起、被改派，或被平台唤醒"
				}
			},
			attemptNo: (e) => `运行 · 第 ${e} 次`,
			runKind: (e, t) => `运行 · 第 ${e} 次${t ? ` · ${t}` : ""}`,
			collabKind: (e) => `协作 · 第 ${e} 次`,
			trigger: (e, t) => ({
				mention: t ? `被 ${t} 的评论 @ 叫起` : "被评论 @ 叫起",
				reassign: "改派",
				wakeup: "平台唤醒",
				rerun: "重跑",
				other: "其他 agent"
			})[e] ?? "",
			triggerLabel: "触发方式",
			collabNote: "同一个 issue 上另一个 agent 的一轮：只在这里显示，不作为结论；附件不下载，也不能在这里取消或重跑。",
			envUnknown: "还不知道跑在哪个运行时上",
			close: "关闭详情",
			edge: (e, t, n) => `${e} → ${t}（${n}）`,
			edgesLabel: "各步之间的连线",
			edgeStates: {
				done: "已走过",
				active: "正在流向",
				fail: "失败",
				pending: "还没到",
				broken: "连接中断",
				retry: "重试"
			},
			fields: {
				localStep: "本地步骤",
				launchedBy: "由谁发起",
				ref: "关联 ID",
				at: "时间",
				issue: "Multica 编号",
				agent: "派给",
				runtime: "运行时",
				kind: "类型",
				device: "设备名",
				runtimeStatus: "运行时状态",
				started: "开始",
				ended: "结束",
				failure: "为什么停下",
				superseded: "已被重跑取代",
				task: "任务 ID",
				messages: "消息",
				result: "结论",
				commit: "提交",
				state: "状态",
				resumeRef: "谁接回的"
			},
			resumedBy: {
				manual: "你手动确认",
				bot: "Bot 确认后接着做",
				botPending: "你在这里确认，Bot 还没接着做",
				botDone: "你在这里确认，Bot 已接着做"
			},
			resumeBotRef: "Bot 记下的位置",
			resultAbove: "完整结果见上面的结果区。",
			notReached: "这一步还没发生。"
		},
		result: {
			title: "结果",
			source: {
				output: "来自任务输出",
				issue_comment: "来自 Multica 评论"
			},
			truncated: "只显示了前一部分，全文在 Multica 里。",
			expand: "展开全文",
			collapse: "收起",
			empty: {
				not_finished: "还在进行，结论回来后显示在这里。",
				no_text: "agent 没有返回文字说明。",
				cancelled: "已取消，没有结论可以接回。",
				restricted: "这个项目的内容受限，按原样不显示。"
			},
			seeInMultica: (e) => `可以在 Multica 中打开 ${e} 查看完整记录。`,
			openInMultica: (e) => `在 Multica 中打开 ${e}`,
			artifacts: "产出",
			kinds: {
				commit: "提交",
				branch: "分支",
				pr: "链接",
				link: "链接",
				multica_issue: "Multica 编号",
				file: "文件"
			},
			unchecked: "待你确认",
			failureTitle: "为什么失败",
			lastAttempt: "上一次为什么没完成",
			filesTitle: "产出文件",
			fileStates: {
				downloaded: "已下载",
				rejected: "已拒收",
				pending: "下载中 / 等待重试"
			},
			fileReasons: {
				name_has_path: "文件名里带路径（/、\\ 或 ..），为安全起见没有接收。",
				too_large: "文件超过 100 MiB。",
				attachment_missing: "Multica 上找不到这个附件。",
				attachment_wrong_task: "这个附件属于别的任务。",
				uploader_not_agent: "附件不是 agent 上传的。",
				uploader_mismatch: "上传者不是这个任务的 agent。",
				size_mismatch: "大小和 agent 声明的不一致。",
				attachment_not_declared: "任务上有这个附件，但 agent 的结论里没有列出它。",
				sha256_mismatch: "sha256 和 agent 声明的不一致，文件可能被改过。",
				redirect_not_https: "下载时被跳转到了非 https 地址。",
				redirect_not_allowed: "下载时被跳转到了不允许的地址（私网或本机）。",
				redirect_without_location: "下载跳转没有给出目标地址。",
				too_many_redirects: "下载跳转次数太多。",
				download_failed: "下载连续失败了 5 次。",
				invalid_id: "附件 ID 的格式不对。",
				invalid_task_id: "任务 ID 的格式不对。"
			},
			downloadHttp: (e) => `下载失败（HTTP ${e}）。`,
			rejectedRaw: (e) => `已拒收（${e}）`,
			download: "下载",
			downloadName: (e) => `下载 ${e}`,
			preview: "预览",
			hidePreview: "收起预览",
			previewCut: "只显示了开头一部分。",
			fileFailed: "没能取到文件，下次同步后再试。",
			pendingHint: "下一次同步（约 30 秒）会更新。",
			rejectedHint: (e) => `有 ${e} 个文件没通过核对、已拒收。确认并接回的话，只会用到已下载的文件。`,
			pendingConfirmHint: (e) => `还有 ${e} 个文件在下载，建议下载好再确认。`,
			sha: "sha256",
			stalledTitle: "为什么停住了",
			suggestion: "建议",
			raw: "原始记录",
			attemptsTitle: "各次尝试",
			attemptLine: (e, t) => `第 ${e} 次 · ${t}`,
			superseded: "已被重跑取代",
			noMessages: "这一次没有保存消息。",
			messagesNote: "这里只存消息摘要，较早的尝试可能不全；全文在 Multica 里。",
			rawFields: {
				issue: "Issue",
				task: "任务 ID",
				comment: "评论 ID",
				channel: "结论来源",
				task_status: "Multica 状态",
				failure_reason: "failure_reason",
				runtime_status: "运行时"
			},
			rawHint: "排查用：到 Multica 里搜索这个 issue 编号，能看到每一次尝试和消息。",
			copy: "复制",
			copied: "已复制",
			copyId: (e) => `复制 ${e}`,
			openLink: "打开 ↗"
		},
		failure: {
			queued_expired: {
				why: "任务在队列里等太久，还没被运行时领走就过期了。",
				action: "看看 agent 的运行时在不在线，再重跑。"
			},
			runtime_offline: {
				why: "跑这个 agent 的机器掉线了。",
				action: "换一个在线的 agent 重跑。"
			},
			runtime_access_revoked: {
				why: "这个运行时对这条任务的访问被撤销了。",
				action: "到 Multica 检查运行时的归属和共享，再重跑。"
			},
			runtime_reconnect_timeout: {
				why: "跑这个 agent 的机器掉线后，没有及时连回来。",
				action: "检查那台机器，或换一个在线的 agent 重跑。"
			},
			runtime_recovery: {
				why: "这次执行进行到一半时，那台机器上的 Multica daemon 重启了，这次执行因此中断。",
				action: "Multica 还在重试就先等等；次数用完了就重跑。"
			},
			timeout: {
				why: "任务超过了时间限制。",
				action: "重跑，或把这一步拆小一点。"
			},
			cleanup_unconfirmed: {
				why: "Multica 没能确认上一轮已经清理干净，所以停掉了这一次。",
				action: "重跑；反复出现的话，重启那台机器上的 daemon。"
			},
			cleanup_blocked: {
				why: "运行时上的清理卡住了，任务没法继续。",
				action: "检查那台机器（磁盘空间、残留进程），再重跑。"
			},
			iteration_limit: {
				why: "agent 在做完之前用完了允许的轮数。",
				action: "把这一步写小一点、写清楚，再重跑。"
			},
			agent_blocked: {
				why: "agent 卡住了没法继续，例如缺了它拿不到的东西。",
				action: "到 Multica 看它说了什么，补上需要的，再重跑。"
			},
			api_invalid_request: {
				why: "Multica 认为为这条任务发出的请求不合法。",
				action: "到 Multica 看看这条任务，再重跑或重新交出。"
			},
			skill_bundle_unavailable: {
				why: "运行时上加载不了这个 agent 需要的技能。",
				action: "到 Multica 检查 agent 的技能，再重跑。"
			},
			runtime_cli_timeout: {
				why: "运行时上的执行端没有及时响应。",
				action: "检查那台机器上的执行端，再重跑。"
			},
			environment_prepare_failed: {
				why: "准备工作环境失败了，例如拉取代码。",
				action: "检查那台机器能不能访问代码仓库，再重跑。"
			},
			invalid_task_identity: {
				why: "Multica 在运行时上核对不了这条任务的身份。",
				action: "重跑；反复出现就检查 daemon 的版本。"
			},
			runtime_access_denied: {
				why: "这个运行时没有权限跑这条任务。",
				action: "检查运行时的归属和共享，换一个你能用的再重跑。"
			},
			"agent_error.provider_auth_or_access": {
				why: "模型服务拒绝访问（凭证或权限不对）。",
				action: "检查那个运行时的模型访问（Bedrock 要看角色有没有 bedrock:InvokeModel），再重跑。"
			},
			"agent_error.provider_quota_limit": {
				why: "模型额度用完了。",
				action: "等额度恢复或调高额度，再重跑。"
			},
			"agent_error.provider_capacity_or_rate_limit": {
				why: "模型服务繁忙或被限流。",
				action: "过一会儿再重跑。"
			},
			"agent_error.provider_server_error": {
				why: "模型服务出了服务端错误。",
				action: "过一会儿再重跑。"
			},
			"agent_error.provider_network": {
				why: "运行时连不上模型服务。",
				action: "检查那台机器的网络，再重跑。"
			},
			"agent_error.process_failure": {
				why: "agent 进程出错退出了。",
				action: "到 Multica 看执行记录，再重跑。"
			},
			"agent_error.empty_or_unparseable_output": {
				why: "agent 的输出是空的，或读不出来。",
				action: "到 Multica 看执行记录，再重跑。"
			},
			"agent_error.agent_timeout": {
				why: "agent 跑得太久，被停掉了。",
				action: "重跑，或把这一步拆小一点。"
			},
			"agent_error.context_overflow": {
				why: "对话超出了模型能处理的长度。",
				action: "把这一步拆小或缩短说明，再重跑。"
			},
			"agent_error.missing_config": {
				why: "执行端缺少必要的配置，例如模型。",
				action: "到 Multica 检查 agent 的设置，再重跑。"
			},
			"agent_error.model_not_found_or_unavailable": {
				why: "选的模型在这里用不了。",
				action: "在 agent 设置里换一个可用的模型，再重跑。"
			},
			"agent_error.runtime_version_unsupported": {
				why: "执行端的版本不受支持。",
				action: "更新那台机器上的执行端，再重跑。"
			},
			"agent_error.runtime_missing_executable": {
				why: "那台机器上没有装执行端。",
				action: "装好之后再重跑。"
			},
			"agent_error.unknown": {
				why: "agent 失败了，Multica 没有说明原因。",
				action: "到 Multica 看执行记录，再重跑。"
			},
			runtime_offline_task_running: {
				why: "运行时不在线，任务停在半路。",
				action: "等它回来、取消，或重跑。"
			},
			no_attempt_result: {
				why: "agent 跑完了，但没有给出结论。",
				action: "在说明里写明要输出结论行，再重跑。"
			},
			line_too_long: {
				why: "结论行太长，读不了。",
				action: "让 agent 输出短一点的结论行，再重跑。"
			},
			invalid_json: {
				why: "结论行不是合法的 JSON。",
				action: "重跑。"
			},
			unknown_schema_version: {
				why: "结论格式版本不认识，按失败处理。",
				action: "更新 App，或重跑。"
			},
			missing_fields: {
				why: "结论行缺少必填字段。",
				action: "重跑。"
			},
			invalid_field: {
				why: "结论行里有字段的值不合法。",
				action: "重跑。"
			},
			no_sha: {
				why: "结论里没有有效的提交号。",
				action: "agent 能提交之后再重跑。"
			},
			attempt_id_mismatch: {
				why: "结论属于另一次执行。",
				action: "重跑，拿到这一次的结论。"
			},
			create_outcome_unknown: {
				why: "交出时被打断，不确定 issue 是否建好。为避免重复，App 不会自动重试。",
				action: "去 Multica 看一眼，需要时重新交出。"
			},
			launch_interrupted_before_issue: {
				why: "上传附件时交出被打断，当时还没有建 issue，所以这次没有交出。",
				action: "重新交出就行，不用去 Multica 找。"
			},
			launch_failed: {
				why: "交出失败了。",
				action: "检查连接，再重新交出。"
			}
		},
		failureOther: (e) => `Multica 报告失败（${e}）。`,
		failureOtherAction: "到 Multica 里打开看具体情况，需要时重跑。",
		pill: {
			label: "连接",
			connected: (e, t) => e ? `已连接 · ${e} · ${t} 个 agent 在线` : `已连接 · ${t} 个 agent 在线`,
			unreachable: "连不上 Multica",
			notConnected: "未连接"
		},
		off: {
			title: "先连上你的 Multica",
			body: "连上之后，交出去的每一步都会出现在这里：在谁手上、走到哪、回来了什么、要不要你动手。",
			existingTitle: "我已经有 Multica",
			existingBody: "在浏览器里登录一次（10 分钟内完成），或者粘贴一个短期令牌。",
			existingCta: "去连接",
			newLater: "还没有 Multica？点「去连接」，里面有分步向导，一步步带你在自己的 AWS 账号里用 CloudFormation 部署一个。"
		},
		empty: {
			title: "还没有交出去的活",
			body: "挑一个耗时的本地步骤，比如完整测试或长时间构建，交给一个 agent。你继续做别的，结论回来时这里会告诉你。",
			example: (e) => `例如：把「跑完整集成测试」交给 ${e}。`,
			exampleNoAgent: "例如：把「跑完整集成测试」交给云上的 agent。",
			agentsTitle: "在线的 agent",
			noAgents: "这个工作区还没有在线的 agent。打开 Agents 页签看看能加什么。",
			cta: "交出第一步"
		},
		setup: {
			title: "开始使用",
			connect: "连上 Multica",
			connectTodo: "还没连接。",
			connectDone: "已连接。",
			runtime: "准备一个在线的运行时",
			runtimeTodo: "agent 要跑在运行时上：在一台电脑或云上机器启动 Multica daemon，它会自己出现。",
			runtimeOffline: (e) => `已有 ${e} 个，现在都不在线。`,
			runtimeDone: (e) => `${e} 个在线。`,
			agent: "在 Multica 里新建 agent",
			agentTodo: "在 Multica 的页面里建，挂在一个运行时上；App 带你过去。",
			agentDone: (e) => `有 ${e} 个可以交活。`,
			agentsOffline: (e) => `已有 ${e} 个，它们的运行时都不在线。`,
			launch: "交出第一步",
			launchTodo: "选一个 agent，把耗时的步骤交给它。",
			states: {
				done: "已完成",
				now: "下一步",
				later: "还没到"
			}
		},
		agents: {
			title: "Agents",
			intro: "agent 在 Multica 里。这里能看到你能把活交给谁、它们各跑在哪个运行时上；新建和共享都在 Multica 自己的页面里做。",
			mine: "我的",
			shared: "团队共享的",
			none: "还没有。",
			runtimesTitle: "运行时",
			kinds: {
				ec2_runner: "云上 runner",
				personal_device: "个人电脑",
				agentcore: "AgentCore",
				unknown: "位置未知"
			},
			unknownHint: "从它在 Multica 里的名字看不出跑在哪。启动 daemon 时加 --device-name ec2-<名字>（云上 runner）、agentcore-<id>（AgentCore）或 device-<你的名字>（个人电脑），这里就能显示类型。",
			online: "在线",
			offline: "离线",
			statusUnknown: "状态未知",
			runsOnLabel: "运行在",
			offlineWhy: (e) => `离线是因为运行时离线：${e} 上的 daemon 没在跑。`,
			statusUnknownWhy: "还不知道它的运行时在不在线。",
			seen: (e) => `${e}在线`,
			recentTask: (e) => `最近任务：${e}`,
			newHere: "在这里新建 ↗",
			openMultica: "在 Multica 中查看 agent ↗",
			unsorted: "还分不出是谁的",
			unsortedHint: "App 暂时判断不了这些 agent 归谁：还没记下你的 Multica 账号。下次同步会自动补上，之后「我的」就能分出来。",
			noneIn: (e) => `${e}：还没有。`,
			noRuntimes: "还没有运行时。agent 要跑在运行时上：在一台电脑或云上机器启动 Multica daemon，它就会出现在这里。",
			noAgentsHasRuntime: (e) => `有 ${e} 个在线的运行时，还没有 agent。在其中一个上新建 agent，之后就能把活交给它。`,
			noAgentsNoRuntime: "还没有 agent。agent 要跑在在线的运行时上，现在没有在线的运行时：先准备一个运行时。",
			offlineMore: (e) => `另有 ${e} 个离线`,
			handTo: "交给它",
			handToLabel: (e) => `把一步交给 ${e}`,
			kindInfo: "怎么标注类型",
			namingTitle: "怎么让它显示类型",
			kindIcons: {
				ec2_runner: "EC2",
				personal_device: "PC",
				agentcore: "AC",
				unknown: "?"
			}
		},
		wiz: {
			back: "上一步",
			next: "下一步",
			syncNow: "现在检查",
			who: "谁在做",
			confirm: "要不要你确认",
			soon: "即将支持",
			pilot: "试点",
			previewOnly: "仅预览，不会保存：这些设置不会发到任何地方，关掉或完成向导之后就没了。这里先展示将来「在 AWS 创建」做好以后会问哪些设置。",
			noLink: "还不知道 Multica 的网页地址，暂时没有直达链接。请打开 Multica，进入 Agents。",
			linkReasons: {
				workspace_slug_unknown: "App 还不知道这个工作区的网页地址，暂时没有直达链接。先同步一次，一般就有了。",
				web_url_unknown: "连接时没有保存 Multica 的网页地址，所以没有直达链接。到连接设置里补上。"
			},
			syncFirst: "同步一次",
			connectFirst: "先连上 Multica。连上之后，这里才看得到运行时和 agent。",
			openConnection: "连接设置",
			online: (e) => `${e} 个在线`,
			newBadge: "新发现",
			found: "已发现，在线",
			offline: "离线",
			offlineSeen: (e) => `离线 · 最后在线 ${e}`
		},
		flowA: {
			cta: "准备运行时",
			title: "准备运行时",
			steps: {
				a1: "选类型",
				a3b: "模型",
				now: "分步向导",
				device: "启动",
				a7: "等待发现",
				a8: "下一步"
			},
			meta: {
				a1: {
					who: "App",
					confirm: "不需要"
				},
				a3b: {
					who: "你来选；App 显示 Multica 报告的情况",
					confirm: "不需要（这一版不调用 AWS）"
				},
				now: {
					who: "负责那台机器的人（运维或平台 owner），在你们自己的基础设施上",
					confirm: "App 这边不需要：App 不调用 AWS，也不在那台机器上执行任何东西"
				},
				device: {
					who: "你，在那台电脑上",
					confirm: "App 这边不需要：命令由你自己运行，App 不会在那台电脑上执行任何东西"
				},
				a7: {
					who: "daemon 注册到 Multica，App 读取",
					confirm: "不需要"
				},
				a8: {
					who: "App",
					confirm: "不需要"
				}
			},
			a1Title: "准备哪一类运行时？",
			a1Hint: "agent 将来跑在这里。它启动后，Multica 会自己发现；之后在 Multica 里在它上面新建 agent。",
			kinds: {
				runner: {
					title: "云上 runner",
					body: "你 AWS 账号里的一台 EC2。合上电脑它照样在干，适合长时间构建和测试。",
					cost: "EC2 按开机时长计费，另有模型调用费用。",
					time: "平台 owner 在自己的终端按分步向导开通：共 19 步，约 45～60 分钟。App 生成参数文件，每一步给一条命令。"
				},
				device: {
					title: "我或同事的电脑",
					body: "跑在那台电脑上，开着机、联着网时干活。适合要用本地文件、本地工具或内网的活。",
					cost: "没有云上机器的费用；模型调用走那台电脑自己的登录。",
					time: "装好 Multica CLI 后几分钟。"
				},
				agentcore: {
					title: "AgentCore",
					body: "在 Amazon Bedrock AgentCore 的托管会话里跑长任务（每次最长约 7.5 小时）。",
					cost: "按 AgentCore 会话用量计费，另有 bridge 机器（EC2）和模型调用费用。",
					time: "试点；平台 owner 按自己的需求修改 App 自带的 CloudFormation 参考模板，在自己的终端按分步向导开通：共 20 步，约 60～75 分钟。"
				}
			},
			costLabel: "费用",
			timeLabel: "准备时间",
			existing: (e, t) => `Multica 已发现这类运行时 ${t} 个（${e} 个在线）。`,
			useDevice: "改用一台电脑",
			alreadyStarted: "已经在别处启动了，直接等它",
			agentcoreSoon: "AgentCore 处于试点阶段。已实测验证：经 Multica 单次派发、长任务（约 3 分钟）、取消，以及结论接回 App 看板。还没验证：长时间运行（无进展看门狗和时长上限）。取消后 Multica 里的 issue 仍显示 todo，这是 Multica 的原生行为，状态以这里的卡片为准。App 不开通它：由平台 owner 用 IaC 开通，App 只说明步骤，并在运行时在线后发现它。",
			a3b: {
				title: "模型与调用方式",
				hint: "这里的 agent 调用哪个模型、凭什么调用。App、Multica 和你的 Bot 都不经手模型密钥。",
				recommended: "推荐",
				other: "其他方式",
				where: "凭证放在哪",
				rows: {
					ec2_runner: {
						recommended: "Bedrock + 实例角色（IAM）：角色只允许调用所选的 Claude 模型",
						other: "Anthropic API Key",
						where: "IAM：不落任何密钥。API Key：存在 AWS Secrets Manager，runner 启动时读取"
					},
					agentcore: {
						recommended: "Bedrock + AgentCore 执行角色（IAM）",
						other: "由 agent 代码自己配置",
						where: "执行角色"
					},
					personal_device: {
						recommended: "那台电脑自己的登录（例如 Claude Code 登录，或本机 AWS 凭证）",
						other: "无",
						where: "只在那台电脑上"
					}
				},
				checksTitle: "Multica 对这类运行时报告的情况",
				checksNone: "还没有这类运行时，暂时没有可显示的。",
				deviceCheck: "在那台电脑上检查：终端里运行 claude，能正常回答就行；如果走 Bedrock，运行 aws sts get-caller-identity，看到的应该是你预期的账号。App 不收集任何凭证。",
				noAws: "这一版只把你的选择留在这个页面里，不检查区域和角色，也不调用 AWS。"
			},
			fields: {
				name: "设备名",
				nameHelp: (e) => `Multica 会把它写进运行时名称，以「${e}」开头就能看出跑在哪。不能有空格、「(」「)」或「 · 」。`,
				model: "模型",
				modelHelp: "上面的 agent 通过 Bedrock 调用的 Claude 模型。确认这个区域已经开通了它。",
				auth: "调用方式",
				auths: {
					iam: {
						title: "Bedrock + 实例角色（推荐）",
						body: "角色只允许调用所选的 Claude 模型，不保存任何密钥。"
					},
					key: {
						title: "Anthropic API Key",
						body: "密钥由你自己存进 AWS Secrets Manager，App 只记它的 ARN。"
					},
					agentcore: {
						title: "Bedrock + AgentCore 执行角色",
						body: "由执行角色调用模型，不保存密钥。"
					},
					local: {
						title: "那台电脑自己的登录",
						body: "执行端用它在那台电脑上已有的登录，不会复制到 App。"
					}
				},
				secretArn: "Secrets Manager ARN",
				secretHelp: "只填 ARN，不要填密钥本身。"
			},
			nameProblem: {
				empty: "给它起个名字。",
				reserved: "名字里不能有空格、「(」「)」或「 · 」。",
				prefix: (e) => `不以「${e}」开头，Multica 里就看不出它跑在哪。仍然可以继续。`
			},
			secretProblem: "这看起来不是 Secrets Manager 的 ARN（arn:aws:secretsmanager:…）。",
			cloud: {
				hint: "App 不建它，也不持有 AWS 凭证。部署向导一步步带你（或平台 owner）完成：它为 App 自带的 CloudFormation 参考模板生成参数文件，每一步给一条命令，由你在自己的终端、自己的 AWS 账号里执行。每次写入 AWS 之前都会先列出改动，等你输入 yes。",
				open: "打开分步向导",
				resumeHint: "中途关掉了？再打开会从原处继续。",
				go: "已经在启动了，等它出现"
			},
			deviceTitle: "在那台电脑上启动",
			deviceHint: "在要跑 agent 的那台电脑上运行。App 不收集任何凭证。",
			deviceSteps: [
				{
					title: "在那台电脑上登录 Multica",
					body: "装好 Multica CLI，用将来拥有这个 agent 的账号登录。"
				},
				{
					title: "确认执行端能用",
					body: "例如这台电脑上的 Claude Code 已经登录。模型调用走这台电脑自己的登录。"
				},
				{
					title: "启动 daemon",
					body: "它会把这台电脑注册到 Multica，成为一个运行时。想让 agent 接活时，保持它在运行。device- 这个前缀让你在 Multica 里一眼看出它跑在哪：会显示成「Claude (device-你的名字)」。"
				}
			],
			a7Title: "等 Multica 发现它",
			a7Hint: "daemon 启动后，Multica 会自己发现这个运行时，不用在 App 里登记。这里每 10 秒刷新一次。",
			a7Waiting: "这类运行时还没有在线的，正在等…",
			a7Slow: (e) => `已经等了 ${e} 分钟还没看到。可以检查这些（App 不会替你重试任何操作）：`,
			a7Tips: {
				device: [
					"那个终端里的 daemon 还在运行吗？",
					"CLI 登录的是不是同一个 Multica 工作区？",
					"那台电脑能访问 Multica 的地址吗？"
				],
				cloud: [
					"那台机器上的 daemon 在运行吗？看 start-runner-daemon.sh 或 bridge unit 的日志。",
					"这台机器能访问 Multica 的地址吗？",
					"daemon 用的是运行时 owner 账号的 PAT 吗？",
					"执行端装好了吗？claude 低于 2.0.0 时 daemon 注册不上。"
				]
			},
			a7Pick: "用这个运行时",
			a8Title: "可以在上面建 agent 了",
			a8Body: (e) => `${e} 已在 Multica 里在线。下一步在 Multica 里在它上面新建 agent。`,
			a8Cta: "在这个运行时上新建 agent",
			a8Done: "回到 Agents"
		},
		model: {
			unchecked: "未检测",
			modelIs: (e) => `模型：${e}`,
			modelUnknown: "模型：未知（Multica 没有记录）",
			authIs: (e) => `调用方式：${e}`,
			auth: {
				iam_role: "IAM 角色",
				api_key_secret: "Secrets Manager 里的 API Key",
				local_login: "本机登录",
				unknown: "未检测"
			},
			invokeOk: (e) => `最近一次调用成功（${e}）`,
			invokeFail: (e) => e ? `最近一次调用失败：${e}` : "最近一次调用失败",
			invokeUnchecked: "最近一次调用：未检测",
			allUnknown: "模型：跑过第一个任务后显示",
			howToCheckTitle: "检查方法",
			failures: {
				"agent_error.provider_auth_or_access": "没有模型的访问权限（凭证或权限不对）",
				"agent_error.missing_config": "执行端缺少模型配置",
				"agent_error.model_not_found_or_unavailable": "这里用不了这个模型",
				"agent_error.provider_quota_limit": "模型额度用完了"
			},
			howToCheck: {
				cloud: "检查方法：交一个小任务，结束后这一行会显示模型调用是否成功；机器上的角色需要有这个区域所选模型的 bedrock:InvokeModel 权限。",
				device: "检查方法：交一个小任务；或者在那台电脑上运行 claude，能正常回答就行。"
			}
		},
		chat: {
			crewTitle: "本机 Kiro Crew 里的 Bot",
			crewHint: "它们的对话在 Kiro Crew 里。App 只负责打开对话，不会替你发任何消息。",
			crewEmpty: "还没有可显示的 Bot。在 App 详情页批准「读取你的 Bot」，并勾选允许这个 App 看到的 Bot。",
			open: "打开对话",
			inMultica: "在 Multica 中对话 ↗",
			unavailable: (e) => `这个版本的 Kiro Crew 还不能从 App 打开对话。请在 Kiro Crew 左侧找到「${e}」打开。`,
			unavailableAll: "这个版本的 Kiro Crew 还不能从 App 打开对话，所以这里不放按钮。请在 Kiro Crew 左侧找到这些 Bot。",
			botStatus: {
				idle: "空闲",
				busy: "忙碌",
				working: "工作中",
				online: "在线",
				offline: "离线"
			}
		},
		aiSetup: {
			hint: "也可以让 Kiro Crew 里的 AI agent 先问清你的情况，再帮你写好脚本。命令仍然由你自己运行，它不会调用 AWS 或 Multica。",
			button: "让 AI 帮我搭",
			buttonFor: (e) => `让 AI 帮我搭 · ${e}`,
			toBot: "交给我的 Bot…",
			botLabel: "Bot",
			openInBot: (e) => e ? `在它的对话里打开 · ${e}` : "在它的对话里打开",
			message: (e, t) => `用 agent-space-setup skill 帮我搭「${e}」（flow=${t}）。先问我的情况，再写脚本；脚本由我自己运行。`,
			copyIntro: "没能打开对话：复制下面这段话，在 Kiro Crew 里新开一个对话粘贴："
		},
		recipeSetup: {
			hint: "想搭上面没有的环境？AI agent 会读这个 App 自带的环境清单，列给你挑。",
			button: "让 AI 帮我搭其他环境",
			message: "用 agent-space-setup skill：列出 setup-recipes/ 里的环境让我挑一个。先问我的情况，再写脚本；脚本由我自己运行。",
			runtimeHint: "想让 AI 一步步带着做？不用在上面选类型，AI agent 会列出这个 App 自带的环境，问清你的情况，每一步写一个脚本，你运行后把输出贴回给它。",
			runtimeMessage: "用 agent-space-setup skill：我是从「准备运行时」进来的，想准备一个运行时。列出 setup-recipes/ 里的环境让我挑一个，能准备运行时的排在前面。先问我的情况，再写脚本；脚本由我自己运行。"
		},
		flowB: {
			cta: "新建 agent",
			title: "新建 agent",
			steps: {
				b1: "选运行时",
				b2: "推荐填写",
				b3: "去 Multica 新建",
				b4: "回到 App",
				b5: "共享给团队"
			},
			meta: {
				b1: {
					who: "App，读 Multica",
					confirm: "不需要"
				},
				b2: {
					who: "App 给建议，你都可以改",
					confirm: "不需要"
				},
				b3: {
					who: "你，在 Multica 的页面里",
					confirm: "需要：在 Multica 里由你提交"
				},
				b4: {
					who: "App，读 Multica",
					confirm: "不需要；试跑走正常的交出流程，由你提交"
				},
				b5: {
					who: "你，在 Multica 里（可选）",
					confirm: "需要：在 Multica 里由你提交"
				}
			},
			b1Title: "它跑在哪个运行时上？",
			b1Hint: "Multica 已发现的运行时，按类型分组。",
			b1None: "现在没有在线的运行时，agent 还没地方放。先准备一个运行时。",
			b1Prepare: "准备运行时",
			b1OfflineTitle: "离线（不能选）",
			b2Title: "推荐填写",
			b2Hint: "把这些抄到 Multica 的页面里。名称带上跑在哪，以后选的时候一眼能看出来。",
			fields: {
				name: "名称",
				description: "说明",
				executor: "执行端与模型",
				runtime: "运行时",
				visibility: "谁能用",
				share: "共享名单"
			},
			runsOn: (e, t) => e ? `跑在${e}（${t}）上` : `跑在 ${t} 上`,
			defaultModel: "默认模型",
			private: "只有你",
			shareNone: "空（默认）",
			b3Title: "去 Multica 新建",
			b3Hint: "这一步打开 Multica 自己的页面。agent 在那里建，给谁用也在那里定；App 不会创建 agent。",
			b3Open: "打开 Multica 的新建页 ↗",
			b3Prefill: "链接会预选这个运行时（它不在你的可选列表里时，在页面里另选一个）。",
			agentName: (e, t) => t ? `${e}（${t}）` : e,
			b3Done: "我在 Multica 建好了",
			b4Title: "回到 App",
			b4Waiting: "还没看到新 agent。在 Multica 建好后几秒内会出现在这里。",
			b4Ready: "已就绪",
			b4Try: "交一个小任务试试",
			b5Title: "共享给团队（可选）",
			b5Hint: "共享名单在 Multica 的 agent 设置里改。App 不改共享名单。",
			b5Open: "在 Multica 中查看 agent ↗",
			b5Settings: "在 Multica 打开它的设置 ↗",
			b5Done: "完成"
		},
		errors: {
			invalid_sync_interval: "没有这个间隔可选。请选 10 秒、30 秒、1 分钟或 5 分钟。",
			unauthorized: "令牌无效或已过期。重新登录，或粘贴一个新的短期令牌。",
			forbidden: "Multica 拒绝了这次操作：你的账号没有这项权限。",
			multica_rest_unreachable: "Multica 暂时连不上。检查地址是否可达，或稍后再试。",
			not_connected: "还没连接 Multica。先连接，再继续。",
			invalid_me_response: "这个地址不像是 Multica 服务。检查地址后再试。",
			invalid_json: "Multica 返回了看不懂的内容。确认地址指向 Multica 服务端。",
			http_error: "Multica 返回了意外的结果。稍后再试；一直这样就检查服务器状态。",
			duplicate_title: "Multica 里已经有同名的任务，这次没有新建。换一个标题再交出。",
			response_too_large: "Multica 返回的内容太大，这次没有处理。稍后再试。",
			no_sync_yet: "正在第一次同步，稍等几秒。",
			sync_stale: "已经有一会儿没收到 Multica 的消息了。检查网络，或再同步一次。",
			invalid_multica_url: "地址格式不对：填 Multica 服务端的根地址，比如 https://multica.example.com；本机端口转发可以用 http://127.0.0.1:端口。",
			web_url_required: "本机端口转发时，网页和服务通常在不同端口，请填写 Multica 网页地址（如 3000 端口）。",
			invalid_workspace_id: "请填写 Workspace ID，在 Multica 的工作区设置里可以找到。",
			invalid_pat: "请粘贴一个完整的令牌，不要带空格。",
			mention_not_allowed: "标题和说明里不能 @ 任何人或 agent，去掉 @ 再发出。",
			missing_field: "还差一点：请填写标题，并选择一个 agent。",
			description_too_long: "说明太长了，最多 8000 个字符。",
			unknown_task: "这个任务不是从这里交出的，不能在这里操作。",
			not_assignee_task: "这一轮是同一个 issue 上另一个 agent 跑的。只有交出时指定的 agent 能在这里取消或重跑。",
			rerun_while_collaborating: "另一个 agent 还在处理这个 issue，没有开始重跑：重跑会把它正在处理的这一轮替掉。先等协作结束，或者交一个新任务。",
			not_feedback_round: "这次执行不是由从本 App 发出的意见发起的。",
			task_finished: "这个 agent 这一轮已经交付，issue 上另一个 agent 还在跑，这里没有可取消的，交付的结果会保留。要停下另一个 agent，请在 Multica 里停掉它。",
			unknown_resumption: "找不到这个结果，可能已经处理过了。同步一次看看。",
			feedback_empty: "写下要 agent 改什么。",
			feedback_too_long: "意见太长了，请控制在 4000 字以内。",
			feedback_note_prefix: "意见不能以 /note 开头。",
			feedback_already_pending: "这个任务的意见正在发送中。稍等一下再看。",
			feedback_off: "同步栏里关闭了「提意见继续」。",
			feedback_rounds_used: "这个任务的意见轮数已经用完，可以改为交新任务。",
			feedback_not_now: "只有结果在等你确认、或者任务失败时，才能提意见。",
			feedback_agent_busy: "这个 issue 上还有排队或在跑的任务。等它结束后再发意见。",
			feedback_already_sent: "这一轮已经发过意见了，等下一轮。",
			feedback_stale: "页面读到之后任务有了变化。请重新看一下再发。",
			feedback_blocked: "Multica 没有叫起这个 agent（例如它是私有的，或者它的运行时不能用）。你的评论已经在 issue 上，其他什么都没变。",
			resumption_feedback_continued: "你的意见是基于这个结果提的，请确认更新的那一轮。",
			invalid_feedback_rounds: "「提意见继续」只能设为开或关。",
			attachment_type_not_allowed: "这类文件不能作为附件。可以附：PDF、Word、Excel、PowerPoint、图片（PNG、JPG、GIF、WebP）、文本、Markdown、CSV、TSV、JSON、YAML、日志（log）。",
			attachment_content_mismatch: "文件内容和它的类型对不上（比如把网页改名成 .txt），不能作为附件。如果文件开头是 HTML 标签（比如 <div> 或 <!--），删掉这些标签再附。",
			attachment_too_large: "单个文件最大 20 MB。",
			attachment_too_many: "一次最多 5 个文件。",
			attachment_total_too_large: "所有文件加起来最大 50 MB。",
			attachment_empty: "这个文件是空的。",
			attachment_name_invalid: "这个文件名不能用（是空的、以点开头，或者用 @ 提到了某人）。改个名字再试。",
			attachment_unknown: "有个附件在这里已经找不到了。把它移除，再重新添加。",
			attachment_expired: "有个附件放了超过 24 小时，已被清理。请重新添加。",
			attachment_already_used: "有个附件已经随别的任务或意见发出去了。请重新添加。",
			attachment_changed: "有个附件在添加之后被改过。把它移除，再重新添加。",
			attachment_upload_failed: "文件没能上传到 Multica，所以这次没有交出。可以再试一次，附件还在。",
			attachment_released: "有个文件在上传途中被释放了，所以这次没有交出。重新附上再试。",
			launch_interrupted_before_issue: "上传附件时交出被打断。没有建 issue，可以直接再交出一次。"
		},
		internalError: "App 内部出了点问题。刷新页面再试一次。",
		genericError: "没能完成这一步。稍后再试一次。",
		paren: (e, t) => `${e}（${t}）`,
		backend: {
			unavailable: (e, t) => `App 后台暂时不可用（${e}）。${t}`,
			hint404: "页面和后台的版本对不上。到应用页面更新这个 App，再刷新。",
			hint401: "后台没有认出网关的签名。到应用页面把这个 App 禁用后再启用。",
			hint403: "这个 App 还没启用或没有被信任。到应用页面启用它。",
			hint503: "后台没有在运行。到应用页面把这个 App 禁用后再启用；稍等几秒再刷新。",
			hintMalformed: "后台返回的数据看不懂。到应用页面更新这个 App，再刷新。",
			hintOther: "连不上 App 后台。稍等几秒再刷新；一直这样就在应用页面重启这个 App。"
		},
		launchErrors: {
			createIssue: (e) => `没能在 Multica 建任务。${e}`,
			assign: (e) => `任务已建好，但指派 agent 一直没成功，App 已停止重试。${e}`,
			assignRetrying: (e) => `任务已建好，指派 agent 还没成功。${e}`,
			assignAction: "确认这个 agent 还在、你有权限用它，再交一个新任务。"
		},
		time: {
			never: "还没有",
			justNow: "刚刚",
			seconds: (e) => `${e} 秒前`,
			minutes: (e) => `${e} 分钟前`,
			underMinute: "不到 1 分钟",
			spanMinutes: (e) => `${e} 分钟`,
			spanHours: (e, t) => t ? `${e} 小时 ${t} 分钟` : `${e} 小时`,
			spanDays: (e, t) => t ? `${e} 天 ${t} 小时` : `${e} 天`
		},
		login: {
			stepTitle: "登录 Multica",
			stepHint: "在浏览器里登录一次，App 会替你申请一个 30 天有效的令牌。",
			primary: "在浏览器里登录",
			waiting: "浏览器里登录完，这里会自动连上。10 分钟内有效。",
			reopen: "没看到登录页？再打开一次",
			opens: (e) => `将打开：${e}`,
			cancel: "取消登录",
			pasteToggle: "改用粘贴令牌",
			pasteBack: "改用浏览器登录",
			webUrlToggle: "Multica 网页和服务不在同一个地址？",
			webUrlLabel: "Multica 网页地址",
			webUrlPlaceholder: "例如 http://127.0.0.1:3000",
			webUrlHint: "自建部署时网页常在另一个端口，比如 http://127.0.0.1:3000。本机端口转发时必填；网页和服务是同一个地址时才可以留空。",
			errors: {
				state_mismatch: "这次登录没有通过校验，没有保存任何凭证。再点一次登录。",
				timeout: "登录超时了，没有保存任何凭证。再点一次，10 分钟内完成就好。",
				cancelled: "已取消登录。",
				token_without_expiry: "Multica 发来的令牌没有到期时间，App 没有保存它。到 Multica 里吊销名为 Kiro Crew 的令牌，再试一次。",
				invalid_token_response: "Multica 没有发下令牌，没有保存任何凭证。稍后再试。",
				unauthorized: "Multica 没有认出这次登录，没有保存任何凭证。再试一次，或改用粘贴令牌。",
				forbidden: "Multica 拒绝为这个账号发令牌，没有保存任何凭证。",
				multica_rest_unreachable: "登录完成了，但 App 连不上 Multica 服务地址，没有保存任何凭证。检查上面的 Multica 地址。"
			},
			fallbackError: "登录没有完成，没有保存任何凭证。再试一次，或改用粘贴令牌。"
		},
		connect: {
			title: "连接你的 Multica",
			editTitle: "连接",
			intro: "令牌只交给本机的 App 后台，页面里不会保留。",
			step1: "Multica 在哪里",
			urlLabel: "Multica 服务地址",
			urlHint: "服务端的根地址；本机端口转发用 http://127.0.0.1:端口。",
			workspaceLabel: "Workspace ID",
			workspaceName: "工作区",
			workspaceHint: "工作区的 UUID，在 Multica 的工作区设置里；不是网址里的工作区短名。",
			workspacePlaceholder: "xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx",
			urlPlaceholder: "例如 https://multica.example.com",
			pasteTitle: "粘贴一个短期令牌",
			patLabel: "个人访问令牌",
			patPlaceholder: "在 Multica 设置里新建，有效期选短一些",
			storageLabel: "令牌放在哪里",
			storageFile: "保存在本机",
			storageFileHint: "放在 App 数据目录，只有你的账户可读；重启后不用重新登录。",
			storageMemory: "只放在内存里",
			storageMemoryHint: "这台电脑也在跑 agent 时选它更稳妥；App 重启后需要重新登录。",
			step3: "检查并保存",
			checkBrowser: "登录后，App 会用新令牌问 Multica 一句“我是谁”。答对了才保存。",
			checkPaste: "App 会用这个令牌问 Multica 一句“我是谁”。答对了才保存。",
			checking: "正在检查…",
			save: "检查并保存",
			nothingSaved: (e) => `${e} 这次没有保存任何凭证。`,
			currentTitle: "当前连接",
			webUrl: "Multica 网页地址",
			webUrlNotSet: "未设置，链接用服务地址",
			webUrlEdit: "修改",
			webUrlSave: "保存",
			webUrlCancel: "取消",
			webUrlHelp: "打开 Multica 的链接都用这个地址。留空就用服务地址。不影响登录。",
			webUrlHint: "链接现在打开的是服务地址。自建部署的网页通常在另一个端口，比如 http://127.0.0.1:3000。",
			webUrlLinkHint: "这个链接可能打开的是服务，不是网页。",
			webUrlFix: "改网页地址",
			signedInAs: "登录身份",
			meUnknown: "还没记下你的账号，下次同步会自动补上",
			lastSync: "上次同步",
			dangerTitle: "断开并删除令牌",
			dangerBody: "App 会删掉本机保存的令牌，不再同步 Multica。本地记录会保留。",
			disconnectConfirm: "确定断开？之后要重新登录；记得在 Multica 里吊销这个令牌。"
		},
		launch: {
			title: "交出一步",
			close: "关闭",
			fullscreen: "全屏",
			exitFullscreen: "退出全屏",
			againTitle: (e) => `后续：${e}`,
			stepLabel: "本地步骤（可以不填）",
			stepPlaceholder: "例如：跑完整测试",
			stepHint: "可以不填。结果回来后你这边接着做的那一步，写个简短的名字，之后好认；不填也一样能把结果接回来。",
			missing: (e) => `还差：${e.join("、")}。`,
			titleLabel: "任务标题",
			titlePlaceholder: "agent 在 Multica 里看到的标题",
			titleHint: "Multica 会拒绝已经存在的标题，每次换一个。",
			descriptionLabel: "说明",
			descriptionPlaceholder: "要做什么、做到什么程度算完成。",
			descriptionHint: "不要 @ 任何人或 agent：Multica 会去通知他们。",
			descriptionEmpty: "说明还空着：除了附件，agent 只能看标题来做。也可以就这样交出。",
			agentLabel: "交给谁",
			mine: "我的",
			shared: "团队共享的",
			runsOn: (e, t) => t ? `${t} · 在 ${e} 上` : `跑在 ${e} 上`,
			offlineHint: "离线：可以选，任务会排队，等它在线再跑。",
			noAgents: "这个工作区还没有你能用的 agent：先要有一个在线的运行时，再在 Multica 里新建 agent。",
			noAgentsCta: "去 Agents 页准备",
			previewTitle: "交出后会发生什么",
			preview: (e, t, n) => `App 会在 workspace ${e} 建一个 issue，指派给 ${t}（${n}）。结论回来后出现在「等你处理」，你确认了才算接回。`,
			previewNoAgent: "选一个 agent，就能看到任务会交到哪。",
			sending: "正在交出…",
			submit: "交出去",
			duplicate: (e) => `「${e}」已经交出过了，不会重复建任务。`,
			launched: (e) => `「${e}」已交出，出现在「交出中」。`
		},
		attachments: {
			label: "附件（可以不加）",
			add: "添加文件",
			drop: "或者拖到这里",
			limits: "最多 5 个文件，每个不超过 20 MB，合计不超过 50 MB。可以附 PDF、Word、Excel、PowerPoint、图片、文本、Markdown、CSV、TSV、JSON、YAML、日志（log）。",
			remove: (e) => `移除 ${e}`,
			uploading: "准备中…",
			ready: "已就绪",
			when: "在你按下面的按钮之前，文件只留在这台电脑上；按下以后才随这次操作上传到 Multica。",
			noDelete: "上传后 App 删不掉：要删除文件，需到 Multica 网页删除。",
			agentcore: "这个 agent 跑在 AgentCore 上，现在还看不到附件。换一个跑在电脑或 EC2 runner 上的 agent，或者不带附件。",
			unsupported: "这个版本的 Kiro Crew 不能从页面发送文件。请升级 Kiro Crew，或者让你的 Bot 代为附上。",
			failed: (e, t) => `${e}：${t}`,
			busy: "请等文件准备好。",
			sentTitle: "你发出的附件",
			sentVia: {
				launch: "随任务发出",
				feedback: "随意见发出"
			}
		},
		flowGroup: {
			chip: (e) => `流程 · 第 ${e} 步`,
			chipTitle: (e, t, n) => `${e}：第 ${t} 步，目前已交出 ${n} 步`,
			title: "流程",
			named: (e) => `流程 · ${e}`,
			stepsLabel: (e) => `流程「${e}」的各步`,
			step: (e) => `第 ${e} 步`,
			current: "当前任务",
			open: (e, t) => `打开第 ${e} 步：${t}`,
			offDesk: "已不在任务台上",
			needsYou: "这个流程有一步待你处理",
			knownSoFar: (e) => `目前已交出 ${e} 步；后面的步骤交出后才会出现在这里。`,
			continues: (e) => `接着第 ${e} 步`,
			related: "和打开的任务同一流程",
			laneLabel: (e) => `流程「${e}」的流转：各步画在一张图里`,
			laneHint: "按顺序画出这个流程的每一步：每一步的发起，连在它接着的那一步的接回后面。可以左右滚动（触控板、Shift + 滚轮，或在节点上按方向键）。点任一步，详情显示在下面；Esc 关闭详情。",
			laneStep: (e, t) => `第 ${e} 步 · ${t}`,
			laneMissing: (e) => `没有画出：第 ${e} 步已不在任务台上。`,
			laneBack: (e) => `回到第 ${e} 步`,
			laneJoin: (e, t, n) => `第 ${e} 步接回 → 第 ${t} 步发起（${n}）`
		},
		dw: {
			flows: {
				private: {
					title: "建立 Multica · 内网",
					short: "内网",
					pick: "在你这台电脑上试用。互联网上谁都连不到它，你经两个 SSM 端口转发打开 Multica。云上运行时接不进来。",
					time: "约 35～45 分钟"
				},
				public: {
					title: "建立 Multica · 公网",
					short: "公网",
					pick: "给同事和云上运行时用：在你自己的域名上走 HTTPS，前面是负载均衡器。需要一个你能改 DNS 的域名和一张 ACM 证书。",
					time: "约 50～70 分钟，另加 DNS 生效时间"
				},
				ec2: {
					title: "准备运行时 · 云上 runner",
					short: "云上 runner",
					pick: "你 AWS 账号里的一台 EC2，笔记本合上也照样干活。",
					time: "约 45～60 分钟"
				},
				agentcore: {
					title: "准备运行时 · AgentCore",
					short: "AgentCore",
					pick: "在 Amazon Bedrock AgentCore 的托管会话里跑长任务，经一台 bridge 机器转发。",
					time: "约 60～75 分钟"
				}
			},
			fromZeroTitle: "还没有 Multica？",
			fromZeroBody: "用随 App 一起安装的 CloudFormation 模板，在你自己的 AWS 账号里部署 Multica v0.11.0，一小步一小步来。App 只生成参数文件和命令，命令由你在自己的终端里用自己的 --profile 执行。App 不调用 AWS，也不持有 AWS 凭证。",
			open: "开始",
			stepOf: (e, t, n) => `第 ${e} / 共 ${t} 步 · ${n}`,
			stages: {
				prepare: "准备",
				fill: "填写",
				deploy: "部署",
				live: "打开",
				verify: "验证",
				connect: "连接"
			},
			where: {
				app: "在这个 App 里",
				terminal: "在你的终端",
				web: "在 Multica 网页",
				console: "在 AWS 控制台",
				dns: "在你的 DNS 服务商"
			},
			blocks: {
				what: "做什么",
				run: "复制这条命令",
				open: "打开这个页面",
				fill: "填写",
				check: "怎么确认成功",
				errors: "出错了怎么办",
				file: "参数文件"
			},
			runIn: (e) => `在 ${e} 里执行`,
			allSteps: "全部步骤",
			allStepsTitle: "全部步骤：点哪一步就跳到哪一步",
			cleanupItem: "清理（随时）",
			back: "上一步",
			next: "下一步",
			finish: "完成",
			close: "关闭向导（进度会保留）",
			markDone: "我已完成这一步",
			doneElsewhere: (e) => `已完成（在「${e}」里做过）。也可以再检查一遍。`,
			fixFirst: (e) => `要继续，先填好：${e.join("、")}。`,
			stillStuck: "还不行：把终端输出复制给运维或支持。",
			download: "下载",
			copyFile: "复制内容",
			resumeTitle: (e, t) => `上次做到第 ${e} 步：${t}。`,
			resume: "继续",
			restart: "重新开始",
			restartNote: "「重新开始」只清这条流程，不动公共前置步骤（装工具、选 profile、确认账号）。",
			savedNote: "进度只保存在这台电脑上：做到哪一步，以及你填的值。向导从不要、也从不保存任何令牌、PAT、验证码或密钥。",
			armWarning: "这看起来是 ARM（Graviton）机型。这几份模板用的都是 x86_64 镜像，EC2 会拒绝启动它，stack 随之回滚。请换一个 x86_64 机型，例如 t3 或 m6i。",
			noWafAccept: "我知道：不填 AllowedCidrs，互联网上任何人都能打开登录页。",
			entryHttps: "公网 HTTPS（默认，不用填）",
			entryAlb: "内部负载均衡器",
			finishTitle: "完成",
			finishMultica: "Multica 已经跑起来了。把下面三个值填进连接表单，核对一遍，再点「在浏览器里登录」。",
			finishRuntime: (e) => `接下来 App 等这个运行时出现在 Multica 里，名字是「Claude (${e})」。`,
			fill: "填入连接表单",
			backToAgents: "回到 agents 页",
			urlLabel: "Multica 地址",
			webLabel: "网页地址",
			workspaceLabel: "Workspace ID",
			privateLimit: "内网模式适合在你这台电脑上试用。只有开着两个端口转发的电脑才连得上：隧道开着时这个 App 才能同步，云上运行时（EC2 runner、AgentCore bridge）完全接不进来。在这台电脑上跑 daemon 可以经隧道连上。要接云上运行时或给同事用，请选公网模式；开了 WAF 允许名单的话，把每个运行时的 NAT 出口 IP 加进 AllowedCidrs（本 stack 自己的出口 IP 见输出 NatPublicIp）。",
			loopbackNote: "当前连接的 Multica 地址是回环地址（127.0.0.1 或 localhost）：只有这台电脑能访问，云上的运行时永远连不上。请先建一个公网模式的 Multica，再回来。",
			publicFirst: "建立 Multica · 公网",
			agentcoreUnsupported: "试点阶段的限制：这个运行时上的 agent 只用它的指令和模型。模型必须在部署时的允许清单里，否则任务会失败，并告诉你这个运行时只允许哪些模型。MCP、skills 和 custom_env 暂不支持。",
			creates: {
				private: [
					"一个 stack，multica-<名字>：新建的 VPC，私有子网里的一台 EC2，以及一个给它出站 HTTPS 用的 NAT 网关。Multica v0.11.0 在这台机器上用 Docker Compose 运行（Postgres、8080 端口的 API、3000 端口的网页）。",
					"不开任何入站端口：只能经 SSM 端口转发访问。Postgres 密码和 JWT_SECRET 在 Secrets Manager 里生成。",
					"NAT 网关按小时计费：不用时请清理。数据放在单独的加密卷上，删除 stack 时会先做快照。"
				],
				public: [
					"内网那一套都有：一个 stack multica-<名字>、新建的 VPC、私有子网里的一台 EC2、NAT 网关、Secrets Manager 里的密钥。",
					"另加一个面向公网的 HTTPS 负载均衡器（ALB），挂你的 ACM 证书；80 端口只做跳转。机器只接受负载均衡器的流量。可选再加一个 AWS WAF 允许名单。",
					"负载均衡器和 NAT 网关都按小时计费：不用时请清理。"
				],
				ec2: [
					"你账号里的一台 EC2，跑 Multica daemon 和 Claude Code。不开入站端口，没有公网 IP。",
					"它的角色只能读 owner PAT 那一个密钥、调用你选的那一个 Bedrock 模型、写自己的日志、读自己的安装包。",
					"按开机时长计费，另有模型调用费。完整说明：复制出来的目录里的 ec2-runner/README.md 和 agentcore-bridge/DEPLOY.md。"
				],
				agentcore: [
					"一个 AgentCore Runtime（Bedrock 上的 Claude Code，只用你选的那一个模型），加一台 bridge EC2，让 Multica daemon 和它的令牌都留在 AgentCore 之外。",
					"不开入站端口，没有公网 IP。如果 Multica 在内部负载均衡器后面，它那一侧可以参考 asx-addon 模板。",
					"按 AgentCore 会话用量计费，另有 bridge 机器和模型调用费。完整说明：复制出来的目录里的 agentcore-bridge/DEPLOY.md。"
				]
			},
			problems: {
				missing: "必填。",
				invalid: "和模板接受的格式不一致。",
				loopback: "回环地址只存在于这台电脑本身（比如 SSM 端口转发），运行时那台机器永远连不上。请用公网模式控制面的 HTTPS 地址，或者内部负载均衡器的地址。",
				name: "3–31 个小写字母、数字或连字符，以字母开头。",
				email: "请填写邮箱地址。",
				lowercase: "请用小写：模板和脚本都会拒绝含大写字母的邮箱。",
				region: "例如 us-west-2。",
				profile: "只能用字母、数字和 . _ + -。",
				domain: "一个域名，例如 multica.example.com，不要带 https:// 或路径。",
				certificate: "ACM 证书 ARN：arn:aws:acm:<区域>:<账号>:certificate/<id>。",
				certificateRegion: "证书必须在「选 profile 和区域」那一步选的区域里。",
				cidr: "IPv4 地址段，例如 203.0.113.0/24，用逗号分隔。",
				smtpHost: "请填写主机名。",
				smtpUsername: "不能有空格或引号。",
				secretArn: "请填写 Secrets Manager 密钥的 ARN。",
				instanceType: "机型写法例如 t3.medium：系列、代数，一个点，再加大小。",
				account: "12 位数字。",
				instanceId: "机器 ID，例如 i-0123456789ab。",
				uuid: "一个 UUID，例如 00000000-0000-4000-8000-000000000000。",
				noWaf: "不填允许名单的话，勾上下面这一项才能继续。"
			},
			fields: {
				profile: {
					label: "你的 AWS CLI profile",
					help: "你自己 ~/.aws/config 里的 profile。只用来拼命令，App 不读那个文件。"
				},
				region: {
					label: "区域（Region）",
					help: "所有资源建在哪个区域，例如 us-west-2。"
				},
				account: {
					label: "AWS 账号 ID（选填）",
					help: "12 位数字，用来和 get-caller-identity 打印的账号对照。"
				},
				deploymentName: {
					label: "DeploymentName",
					help: "小写字母、数字和连字符，3–31 个字符。stack 名为 multica-<名字>。"
				},
				adminEmail: {
					label: "AdminEmail",
					help: "唯一能注册、能建 workspace 的邮箱。只接受小写，含大写字母的地址会被拒。"
				},
				instanceType: {
					label: "InstanceType",
					help: "例如 t3.medium。必须是 x86_64 机型（模板用 Ubuntu 24.04 amd64）；要跑三个容器，建议至少 4 GiB 内存。mac*.metal 这类需要专用主机的机型能通过这里的校验，但部署会失败。"
				},
				domainName: {
					label: "DomainName",
					help: "大家打开的域名，例如 multica.example.com。要用你能改 DNS 的域名。"
				},
				certificateArn: {
					label: "CertificateArn",
					help: "所选区域里已签发、覆盖 DomainName 的 ACM 证书。"
				},
				allowedCidrs: {
					label: "AllowedCidrs（建议填）",
					help: "允许通过 WAF 的 IPv4 地址段，用逗号分隔。不填就不建 WAF。以后接云上运行时，它的 NAT 出口 IP 也要加进来。"
				},
				noWafOk: {
					label: "不设允许名单",
					help: "只在你确实列不出地址段时选。"
				},
				smtpHost: {
					label: "SmtpHost",
					help: "留空就跳过：验证码只写进后端日志。"
				},
				smtpPort: {
					label: "SmtpPort",
					help: "STARTTLS 用 587。"
				},
				smtpUsername: {
					label: "SmtpUsername",
					help: "下次打开时不会保留在这台电脑上。"
				},
				smtpFromEmail: {
					label: "SmtpFromEmail",
					help: "发件人地址。"
				},
				smtpPasswordSecretArn: {
					label: "SmtpPasswordSecretArn",
					help: "存 SMTP 密码的 Secrets Manager 密钥的 ARN。不要填密码本身。"
				},
				instanceId: {
					label: "机器 ID",
					help: "粘贴命令打印出来的值（i-…）。后面几步的命令会自动带上它。"
				},
				workspaceId: {
					label: "Workspace ID",
					help: "一个 UUID，在 Multica 的 workspace 设置里（不是网址里的短名）。"
				},
				multicaServerUrl: {
					label: "从子网看到的 Multica 地址",
					help: "不能是 127.0.0.1 或 localhost。公网模式的控制面：https://<DomainName>。内部负载均衡器：http://<它的 DNS 名>。"
				},
				sharedWith: {
					label: "共享给（Multica user id）",
					help: "用逗号分隔的 user id；填 none 表示只给 owner 账号用。"
				},
				purpose: {
					label: "用途",
					help: "例如 main。会成为设备名的一部分。"
				},
				ownerTag: {
					label: "Owner 标签",
					help: "打在每个 stack 上，方便看出是谁的。"
				},
				rDeploymentName: {
					label: "部署名",
					help: "小写字母、数字和 -，最多 20 个字符。会成为设备名的一部分。"
				},
				modelId: {
					label: "Bedrock 推理配置文件",
					help: "这个运行时唯一能调用的模型，例如一个跨区域的 Claude 推理配置文件。"
				},
				foundationModelId: {
					label: "基础模型",
					help: "这个推理配置文件背后的模型。两个 ID 都在 Bedrock 控制台推理配置文件的详情页里。"
				},
				vpcId: {
					label: "VPC ID",
					help: "vpc-…"
				},
				subnetId: {
					label: "私有子网 ID",
					help: "subnet-…，要有一条 0.0.0.0/0 指向 NAT 网关的路由。不分配公网 IP。"
				},
				vpcDnsCidr: {
					label: "VPC DNS 解析地址",
					help: "VPC CIDR 的基地址 + 2，写成 /32（例如 10.0.0.2/32）。不确定的话，后面的只读检查会告诉你正确的值。"
				},
				entry: {
					label: "机器怎么连到 Multica",
					help: "走公网 HTTPS 时，Multica 那一侧不用加规则。"
				},
				apiSgId: {
					label: "Multica 一侧的安全组",
					help: "Multica API 前面的 sg-…。"
				},
				apiPort: {
					label: "Multica API 端口",
					help: "它的监听端口，通常是 80。"
				},
				rInstanceType: {
					label: "机型",
					help: "例如 t3.medium。必须是 x86_64 机型（这里用的 Multica CLI 和 Claude Code 是 linux x86_64 版本）；任务在这台机器上跑，建议至少 2 GiB 内存，构建较重时再加。mac*.metal 这类需要专用主机的机型能通过这里的校验，但部署会失败。"
				},
				bridgeInstanceType: {
					label: "bridge 机型",
					help: "例如 t3.small。必须是 x86_64 机型；bridge 只做转发，t3.small（2 GiB）就够。mac*.metal 这类需要专用主机的机型能通过这里的校验，但部署会失败。"
				},
				rRegion: {
					label: "区域（Region）",
					help: "那里要能用 Bedrock（AgentCore 运行时还要能用 AgentCore）。"
				},
				rAccount: {
					label: "AWS 账号 ID",
					help: "12 位数字。profile 登录的不是这个账号时，脚本会停下。"
				},
				patSecretArn: {
					label: "密钥 ARN（选填）",
					help: "b3 打印出来的值。脚本已经把它记在自己的状态文件里；粘贴到这里，my-deploy.json 也会带上它，然后重新保存一次文件。"
				}
			},
			cmd: {
				versions: "检查工具",
				ssoLogin: "用 AWS SSO 时：先登录",
				whoami: "这个 profile 在哪个账号",
				listCertificates: "这个区域里已签发的证书（只读）",
				getFiles: "把文件从 App 目录复制出来",
				deploy: "部署",
				verify: "验证",
				instanceId: "机器 ID",
				forwardWeb: "终端 1：网页，127.0.0.1:3000",
				forwardApi: "终端 2：API，127.0.0.1:8080",
				dnsTarget: "负载均衡器的 DNS 名",
				loginCode: "终端 3：打开机器上的 shell",
				loginCodeOnHost: "然后在那个 shell 里读出验证码",
				describeSubnets: "这个 VPC 的子网（只读）",
				check: "只读检查",
				a: "制品桶",
				b3: "存 owner PAT",
				b: "AgentCore Runtime",
				c: "建机器",
				net: "网络放行",
				cleanup: "清理",
				deployAll: "熟手选项：一次跑完所有写入步骤（a、b3、b、c，再 net）。每次写入之前照样要输入 yes。两种方式选一种。"
			},
			links: {
				awsCli: "AWS CLI v2 安装页 ↗",
				ssmPlugin: "Session Manager plugin 安装页 ↗",
				acm: "这个区域的 ACM 证书 ↗",
				secrets: "这个区域的 Secrets Manager ↗",
				createStack: "也可以在控制台手动建 stack ↗",
				models: "这个区域的 Bedrock 推理配置文件 ↗",
				subnets: "这个区域的 VPC 子网 ↗",
				stacks: "这个区域的 CloudFormation stack ↗"
			},
			steps: {
				what: {
					title: "会建出什么",
					what: "仅用于演示和评估，不适用于生产环境。看一下这条流程会在你账号里建什么、怎么计费，然后继续。",
					check: "这一步不用执行任何东西。",
					errors: ["不是你要的流程：关掉，换一条。"]
				},
				c1: {
					title: "装好命令行工具",
					what: "需要 AWS CLI v2、Python 3 和 curl。缺哪个就从下面的安装页装上，然后自查一遍。",
					check: "aws --version 显示 aws-cli/2.；其余几条都能打印出版本号。",
					errors: ["aws: command not found：重开一个终端，或者按安装页把它加进 PATH。", "显示 aws-cli/1.：要换成 v2。"]
				},
				c2: {
					title: "选 profile 和区域",
					what: "部署用的 AWS CLI profile，以及所有资源要建在哪个区域。用 AWS SSO 的话先登录。",
					check: "登录页显示成功；终端里没有报错。",
					errors: ["The config profile (…) could not be found：profile 名拼错了，或者还没在 ~/.aws/config 里配。App 不读这个文件，请自己检查。"]
				},
				c3: {
					title: "确认是哪个账号",
					what: "在建任何东西之前，确认这个 profile 指向的就是你要用的账号。",
					check: "打印出 Account 和 Arn：是你要部署的账号，而且不是生产账号。",
					errors: ["ExpiredToken：重新 aws sso login。", "账号不对：回上一步换 profile。"]
				},
				mName: {
					title: "起个名字，填管理员邮箱",
					what: "stack 用部署名命名。管理员邮箱是唯一能注册的邮箱。",
					check: "两个字段都通过校验。",
					errors: ["邮箱带大写字母会被模板和脚本拒绝：改成小写。"]
				},
				mDomain: {
					title: "填你的域名",
					what: "大家要打开的域名。部署完成后，你把它的 DNS 指向负载均衡器。",
					check: "字段通过校验。",
					errors: ["带了 https:// 或路径：只填主机名。"]
				},
				mCert: {
					title: "选好证书",
					what: "同一区域里、覆盖这个域名、已签发的 ACM 证书。在控制台里找，或者用下面的只读命令查。",
					check: "证书状态是「已签发」，并且覆盖你的域名。",
					errors: ["在别的区域：在所选区域里申请或导入证书。", "状态是 PENDING_VALIDATION：先完成 DNS 验证。"]
				},
				mCidrs: {
					title: "限定可以访问的 IP（建议）",
					what: "填了允许名单，就建一个 WAF，只放行这些地址。不填的话任何人都能打开登录页（Multica 自己的登录仍然有效）。",
					check: "字段通过校验，或者你勾选了下面这一项。",
					errors: ["以后要接云上运行时：运行时 NAT 网关的公网 IP 也要加进这个名单（那条流程的「网络放行」一步会提醒）。"]
				},
				mSmtp: {
					title: "发信设置（可选）",
					what: "Multica 用邮件验证码登录。全部留空就跳过：验证码改从后端日志里经 Session Manager 读取。",
					check: "字段通过校验，或者 SmtpHost 留空。",
					errors: ["跳过的话：「第一次登录 Multica」那一步会告诉你怎么从日志里取验证码（需要 Session Manager plugin）。", "邀请同事之前请配好：他们读不到服务器日志。"]
				},
				mSize: {
					title: "选机器大小",
					what: "自己填机型。",
					check: "字段通过校验。",
					errors: ["格式不对：例如 t3.medium。", "这个区域没有的机型，或者 mac*.metal 这类需要专用主机的机型，在这里能通过，但部署那一步会失败：先清理，再换个机型重新部署。"]
				},
				mFiles: {
					title: "取得部署文件",
					what: "模板和脚本随 App 一起安装。先把它们从 App 目录复制出来，这样 App 更新时不会动到你的文件。",
					check: "ls 能看到 template.yaml 和 multica-cp.sh。",
					errors: ["No such file or directory：App 低于 0.4.7（那时还没有 deploy/），先更新 App。"]
				},
				mParams: {
					title: "保存参数文件",
					what: "保存为 multica-params.json，放进 ~/multica-control-plane。",
					check: "文件里是你填的值，包括 ExposureMode。",
					errors: ["下载到了「下载」文件夹：mv ~/Downloads/multica-params.json ~/multica-control-plane/"]
				},
				mDeploy: {
					title: "部署",
					what: "脚本会再显示一次账号和参数，等你输入 yes 才开始创建。",
					check: "最后打印 Outputs 表（InstanceId、WebUrl）。约 10 分钟。",
					errors: ["ROLLBACK_COMPLETE 或 …_FAILED：脚本会打印查看事件的命令；看完原因，先清理再重新部署。", "AccessDenied：这个 profile 缺权限（CloudFormation、EC2/VPC、IAM、Secrets Manager；公网模式还要 Elastic Load Balancing 和 WAF）。"]
				},
				mDnsPoint: {
					title: "把域名指向负载均衡器",
					what: "查出负载均衡器的 DNS 名，然后在你的 DNS 服务商那里给域名加一条 CNAME 指向它（Route 53 可以用 alias 记录）。",
					check: "DNS 服务商那边保存成功。",
					errors: ["根域名不能用 CNAME：改用子域名，或者用 Route 53 alias。"]
				},
				mDnsWait: {
					title: "等 DNS 生效",
					what: "新记录要几分钟，有时更久，才能到处生效。",
					check: "打开 https://<你的域名> 能看到 Multica 登录页，证书有效（要从允许名单里的地址打开）。",
					errors: ["还是旧的结果：DNS 缓存，等几分钟再试。"]
				},
				mVerify: {
					title: "等机器装好并验证",
					what: "检查机器和上面的 Multica，并用 AdminEmail 登录一次。机器还在初始化的话，它最多等 20 分钟。",
					check: "最后一行是「all checks passed」。",
					errors: ["bootstrap not finished：再等几分钟后重跑。"],
					errorsByFlow: {
						private: ["install the AWS Session Manager plugin first：回到「装好命令行工具」。"],
						public: ["GET https://… (DNS not pointed yet, certificate mismatch, or your IP is outside AllowedCidrs)：按括号里的三种原因逐一排查。"]
					}
				},
				mInstanceId: {
					title: "查出机器 ID",
					what: "运行命令，把打印出来的值粘贴到这里。后面几步的命令会自动带上它。",
					check: "打印出 i- 开头的一串。",
					errors: ["输出为空：stack 名不对，或者部署还没完成。"]
				},
				mForward: {
					title: "打开两个端口转发",
					what: "两条命令各开一个终端运行，用 Multica 期间都不要关。",
					check: "两个终端都显示「Waiting for connections...」；浏览器打开 http://127.0.0.1:3000 能看到 Multica 登录页。",
					errors: ["Port 3000 is already in use：本机已经有程序占了这个端口，先关掉它。", "TargetNotConnected：机器还没准备好，回到「等机器装好并验证」。"]
				},
				mLogin: {
					title: "第一次登录 Multica",
					what: "打开网页地址，用 AdminEmail 请求验证码并登录，然后建一个 workspace。配了发信就去邮箱看；没配就用下面的命令从日志里取。",
					check: "登录进去，并建好一个 workspace。",
					errors: ["看不到验证码：只取最后一行；验证码 10 分钟内有效，过期了就重新请求。", "页面显示 403：你的 IP 不在允许名单里。"]
				},
				mWorkspace: {
					title: "复制 Workspace ID",
					what: "在 Multica 的 workspace 设置里复制 Workspace ID，粘贴到这里。",
					check: "字段通过校验。下一步：两个地址和这个 ID 一起填进连接表单。",
					errors: ["用 127.0.0.1，不要换成 localhost：两者是不同的源，登录会失败。"]
				},
				rOwner: {
					title: "准备专用的运行时账号",
					what: "在 Multica 里邀请一个低权限的 member，只用来当这个运行时的 owner；用它登录，生成一个 PAT（mul_…）。先别粘贴到任何地方：「存 owner PAT」那一步会在终端里让你输入，输入时不显示。",
					check: "手上有这个账号的 PAT。",
					errors: ["用了真人账号或 admin：换成专用的 member。", "App 没有 PAT 的输入框：不要把它粘贴到 App 里。"]
				},
				rMultica: {
					title: "运行时连哪个 Multica",
					what: "已经预填了当前连接。机器要能自己访问到这个地址。",
					check: "两个字段都通过校验。",
					errors: ["是回环地址：只有这台电脑能访问（见「会建出什么」）。"]
				},
				rShare: {
					title: "共享给谁",
					what: "除了 owner 账号以外，还有哪些 Multica 成员可以用这个运行时。",
					check: "字段通过校验。",
					errors: ["还没想好：先填 none，以后在 Multica 里再共享。"]
				},
				rNames: {
					title: "起名字",
					what: "设备名由这几项拼成，Multica 里显示的就是它。",
					check: "字段都通过校验。",
					errors: ["超过 20 个字符或有大写字母：模板会拒绝。"]
				},
				rModel: {
					title: "选模型",
					what: "这个运行时唯一能调用的 Bedrock 模型：它的推理配置文件，以及背后的基础模型。",
					check: "两个字段都通过校验。",
					errors: ["不知道填什么：两个 ID 都在 Bedrock 控制台推理配置文件的详情页里。"]
				},
				rNetwork: {
					title: "选网络",
					what: "一个 VPC，以及一个带 NAT 路由的私有子网。用只读命令或者在控制台里列出子网。",
					check: "字段都通过校验。",
					errors: ["DNS 解析地址不确定：先按「VPC CIDR 的基地址 + 2」填，只读检查会告诉你正确的值。"]
				},
				rEntry: {
					title: "走哪种入口",
					what: "走公网 HTTPS（公网模式的控制面）时什么都不用填。走内部负载均衡器时，填它的安全组和端口。",
					check: "字段都通过校验。",
					errors: ["不确定：用「还没有 Multica？」建的公网模式控制面，就选公网 HTTPS。"]
				},
				rSize: {
					title: "选机器大小",
					what: "自己填机型。",
					check: "字段通过校验。",
					errors: ["格式不对：例如 t3.medium。"],
					errorsByFlow: {
						ec2: ["这个区域没有的机型，或者 mac*.metal 这类需要专用主机的机型，在这里能通过，但「建 runner 机器」那一步会失败：删掉那个 stack，换个机型再跑。"],
						agentcore: ["这个区域没有的机型，或者 mac*.metal 这类需要专用主机的机型，在这里能通过，但「建 bridge 机器」那一步会失败：删掉那个 stack，换个机型再跑。"]
					}
				},
				rFiles: {
					title: "取得部署文件，保存参数文件",
					what: "把模板和脚本从 App 目录复制到 ~/agent-space-deploy，再把参数文件保存在那里，命名为 my-deploy.json。文件里没有任何密钥。",
					check: "ls 能看到复制出来的目录和 my-deploy.json。",
					errors: ["No such file or directory：App 低于 0.4.7，先更新 App。", "下载到了「下载」文件夹：mv ~/Downloads/my-deploy.json ~/agent-space-deploy/"]
				},
				rCheck: {
					title: "只读检查",
					what: "在建任何东西之前检查：账号、子网的 NAT 路由、VPC DNS 解析地址、Multica 一侧的安全组，以及模型会路由到哪些区域。",
					check: "身份正确；有 0.0.0.0/0 → nat-… 的路由；没有「WARN: VPC_DNS_CIDR should be …」。",
					errors: ["有这条 WARN：回到「选网络」，改成它给出的值，重新保存文件。", "是回环地址：回到「运行时连哪个 Multica」。"]
				},
				rA: {
					title: "建制品桶",
					what: "一个私有、开了版本控制的桶，放安装包（EC2 user data 最多 16 KB）。每次写入之前都会要你输入 yes。",
					check: "打印出桶名和 VersionId。",
					errors: ["文件里还有 <…> 占位：把那个字段填上，重新保存文件。"]
				},
				rB3: {
					title: "存 owner PAT",
					what: "按提示粘贴「准备专用的运行时账号」那一步的 PAT；输入时不显示，只存进 Secrets Manager。",
					check: "打印出密钥 ARN。",
					errors: ["桶还没建：脚本会停下，提示先跑 a。"]
				},
				rB: {
					title: "建 AgentCore Runtime",
					what: "执行角色（只能调用你选的那一个模型）和 AgentCore Runtime 本身。",
					check: "脚本最后打印 AgentCore Runtime 的 ARN，后面是 READY。",
					errors: ["这个区域没有 AgentCore：换一个有 AgentCore 的区域重新开始。"]
				},
				rC: {
					title: "建机器",
					what: "一台不开入站端口、没有公网 IP 的 EC2。开机时自己装好软件、启动 daemon，之后把运行时共享给你列的成员。",
					check: "CREATE_COMPLETE，并打印出实例和它的安全组。约 10～25 分钟。",
					errors: ["回滚了：bootstrap 日志还在（verify 能看到）；先删掉失败的 stack，才能重跑 c。"]
				},
				rNet: {
					title: "网络放行",
					what: "走公网 HTTPS 时，它会打印 NAT 网关的公网 IP：如果 Multica 开了 WAF 允许名单，把这个 /32 加进 ~/multica-control-plane/multica-params.json 的 AllowedCidrs，再跑一次那边的 deploy。走内部负载均衡器时，它会打印一条入站规则，你审阅后自己加。",
					check: "没有要加的，或者规则 / IP 已经加上。",
					errors: ["机器开机 10 分钟以后才加：daemon 已经不再重试；用 net 打印的命令重启一次实例。"]
				},
				rVerify: {
					title: "验证",
					what: "读取实例状态，以及 bootstrap、share 和 daemon 的日志。",
					check: "有「bootstrap done」，共享日志里有一行以「shared」开头（或者是「nothing to change」）。",
					errors: ["daemon 一直 401：PAT 不对，用 b3 重新存。", "share 失败（403）：这个 PAT 不是运行时 owner 的。"]
				}
			},
			titles: {
				rC: (e) => `建 ${e} 机器`,
				machine: {
					ec2: "runner",
					agentcore: "bridge"
				}
			},
			cleanupTitle: "清理（随时）",
			cleanupWhat: {
				multica: "只删这个脚本建的 stack。删除前会列出所有资源，输入 yes 才删。数据卷的快照会保留，需要你自己删。",
				runtime: "列出这个脚本建的每个 stack、里面的资源，以及保留下来要你自己处理的东西（桶、日志组、密钥、你手动加的规则），输入 yes 才删。PAT 要在 Multica 里吊销。"
			},
			launchChecklist: {
				title: "使用前检查清单",
				common: [
					"aws sts get-caller-identity 显示的是你要用的账号。",
					"stack 是 CREATE_COMPLETE，verify 报告全部通过。",
					"你已经用 AdminEmail 登录并建好了 workspace。",
					"你知道数据在哪：数据卷，以及删除 stack 之后留下的快照。",
					"你知道怎么撤：cleanup 会列出要删的资源，输入 yes 才删。NAT 网关（公网模式还有负载均衡器）按小时计费，不用时请清理。"
				],
				public: [
					"DomainName 的 DNS 已指向负载均衡器，证书状态是 ISSUED。",
					"邀请别人之前已配好 SMTP：被邀请的人读不到服务器日志。",
					"已填 AllowedCidrs；或者你接受登录页直接面向互联网的风险。"
				]
			},
			securityChecklist: {
				title: "安全自查",
				common: [
					"机器在私有子网，没有公网 IP（verify 会检查）。",
					"机器强制使用 IMDSv2。",
					"参数文件、UserData 和模板里都没有密钥；Postgres 密码和 JWT_SECRET 在 Secrets Manager 里。",
					"只有 AdminEmail 能注册（ALLOW_SIGNUP=false），也只有它能建 workspace。",
					"部署用的是最小权限的 profile，不是长期有效的 root 或管理员密钥。需要的权限：CloudFormation、EC2/VPC、IAM（建角色，CAPABILITY_IAM）、Secrets Manager，公网模式还要 Elastic Load Balancing 和 WAF；verify 另需 SSM 的 SendCommand、GetCommandInvocation 和 StartSession。",
					"Session Manager 的访问权限只给运维这台机器的人。verify 在机器上完成登录，只回传 LOGIN_OK 或 LOGIN_FAIL，验证码和会话 token 不会进 SSM 的命令输出历史。验证码 10 分钟内有效，只能用一次。"
				],
				public: [
					"负载均衡器在 443 上挂你的证书；80 端口只做跳转（verify 会检查）。",
					"机器的安全组只接受负载均衡器安全组，端口只有 3000 和 8080。",
					"已开 WAF 允许名单；或者已把风险写下来并接受。",
					"你会关注 Multica 的版本发布，有安全修复时更新固定的镜像。"
				]
			},
			allCommands: "这条流程的全部命令"
		}
	}
}, yt = (e, t) => Object.prototype.hasOwnProperty.call(e, t);
function bt(e, t, n) {
	if (n) return yt(e, n) ? e[n] : yt(t, n) ? t[n] : void 0;
}
function xt(e, t = (t) => t.toLocaleString(e)) {
	let n = vt[e], r = new Intl.DateTimeFormat(e, {
		month: "short",
		day: "numeric",
		hour: "2-digit",
		minute: "2-digit",
		hourCycle: "h23"
	}), i = (e) => r.format(e), a = (e) => bt(n.errors, _t.errors, e) ?? (e?.startsWith("internal_") ? n.internalError : n.genericError), o = (e) => {
		let t = (e || "").replace(/^conclusion_/, "");
		return t.startsWith("create_issue_") ? {
			why: n.launchErrors.createIssue(a(t.slice(13))),
			action: n.failure.launch_failed.action
		} : t.startsWith("assign_") ? {
			why: n.launchErrors.assign(a(t.slice(7))),
			action: n.launchErrors.assignAction
		} : bt(n.failure, _t.failure, t) ?? {
			why: n.failureOther(e || "unknown"),
			action: n.failureOtherAction
		};
	};
	return {
		...n,
		lang: e,
		friendly: a,
		failureText: o,
		loginError: (e) => bt(n.login.errors, _t.login.errors, e) ?? n.login.fallbackError,
		statusWords: (e) => bt(n.status, _t.status, e) ?? {
			label: e,
			meaning: "",
			next: ""
		},
		reasonText: (e) => e ? bt(n.reasons, _t.reasons, e) || (bt(n.failure, _t.failure, e.replace(/^conclusion_/, "")) ? o(e).why : e.startsWith("create_issue_") ? n.launchErrors.createIssue(a(e.slice(13))) : e.startsWith("assign_") ? n.launchErrors.assign(a(e.slice(7))) : bt(n.errors, _t.errors, e) ?? o(e).why) : "",
		actionLabel: (e) => bt(n.actions, _t.actions, e) ?? e,
		fileReason: (e) => (e ? bt(n.result.fileReasons, _t.result.fileReasons, e) : null) || (e && /^download_http_\d{3}$/.test(e) ? n.result.downloadHttp(e.slice(14)) : n.result.rejectedRaw(e || "unknown")),
		dateTime: (e) => {
			if (e == null || e === "") return "—";
			let n = new Date(typeof e == "number" ? e * 1e3 : e);
			return Number.isNaN(n.getTime()) ? String(e) : t(n);
		},
		duration: (e) => {
			let t = Math.floor(e / 6e4);
			if (t < 1) return n.time.underMinute;
			if (t < 60) return n.time.spanMinutes(t);
			let r = Math.floor(t / 60);
			return r < 24 ? n.time.spanHours(r, t % 60) : n.time.spanDays(Math.floor(r / 24), r % 24);
		},
		ago: (e, t = Date.now()) => {
			if (!e) return n.time.never;
			let r = Math.max(0, Math.round((t - new Date(e).getTime()) / 1e3));
			return Number.isNaN(r) ? n.time.never : r < 10 ? n.time.justNow : r < 60 ? n.time.seconds(r) : r < 3600 ? n.time.minutes(Math.round(r / 60)) : i(new Date(e));
		}
	};
}
// src/i18n.ts
var St = c;
function Ct() {
	try {
		if (typeof St.activeLocale == "function") return gt(St.activeLocale());
	} catch {}
	return gt(typeof navigator > "u" ? void 0 : navigator.language);
}
function wt(e) {
	try {
		if (typeof St.fmtDateTime == "function") return St.fmtDateTime(e);
	} catch {}
	return e.toLocaleString(Ct());
}
var Tt = typeof St.useLanguageGeneration == "function" ? St.useLanguageGeneration : () => 0, Et = /* @__PURE__ */ new Map();
function q() {
	Tt();
	let e = Ct(), t = Et.get(e);
	return t || (t = xt(e, wt), Et.set(e, t)), t;
}
// src/lanes.ts
var Dt = [
	"crew",
	"multica",
	"runtime"
], Ot = (e) => e.some((e) => e.lane === "collab") ? [...Dt, "collab"] : Dt, kt = {
	local: "crew",
	resume: "crew",
	issue: "multica",
	dispatch: "multica",
	conclusion: "multica",
	run: "runtime"
}, At = /* @__PURE__ */ new Set([
	"done",
	"active",
	"waiting",
	"running",
	"completed",
	"failed",
	"stalled",
	"cancelled",
	"skipped"
]), jt = (e) => At.has(e) ? e : "waiting";
function Mt(e, t, n) {
	return t && n.status_code === "stalled" ? "stalled" : e.status === "completed" ? "completed" : e.status === "failed" ? "failed" : e.status === "cancelled" ? "cancelled" : ["running", "dispatched"].includes(e.status) ? "running" : "active";
}
function Nt(e) {
	let t = e.timeline.filter((e) => e.node in kt), n = e.attempts ?? [], r = (e) => e.role === "collaborator", i = n.reduce((e, t, n) => r(t) ? e : n, -1), a = (t, n) => ({
		id: `run:${n + 1}`,
		lane: r(t) ? "collab" : "runtime",
		step: "run",
		state: Mt(t, n === i, e),
		at: t.started_at,
		note: t.failure_reason,
		attempt: t,
		attemptNo: t.role ? t.attempt : n + 1,
		role: r(t) ? "collaborator" : "assignee"
	}), o = [], s = (e, t) => e.trigger?.kind === "feedback" ? [{
		id: `feedback:${t + 1}`,
		lane: "crew",
		step: "feedback",
		state: "done",
		at: e.started_at,
		note: null,
		taskId: e.task_id
	}, a(e, t)] : [a(e, t)], c = t.filter((e) => e.node === "run");
	for (let r of t) {
		if (r.node !== "run") {
			o.push({
				id: r.node,
				lane: kt[r.node],
				step: r.node,
				state: jt(r.state),
				at: r.at,
				note: r.note
			});
			continue;
		}
		let t = c.indexOf(r);
		if (n.length) t === 0 && n.forEach((e, t) => o.push(...s(e, t)));
		else {
			let n = t === c.length - 1;
			o.push({
				id: `run:${t + 1}`,
				lane: "runtime",
				step: "run",
				state: n && e.status_code === "stalled" ? "stalled" : jt(r.state),
				at: r.at,
				note: r.note,
				attemptNo: t + 1
			});
		}
	}
	if (n.length && !t.some((e) => e.node === "run")) {
		let e = o.findIndex((e) => e.step === "dispatch") + 1 || o.length;
		o.splice(e, 0, ...n.flatMap(s));
	}
	let l = [];
	for (let t = 1; t < o.length; t += 1) {
		let n = o[t], r = Ft(o, t, e.agent.id);
		if (!r) continue;
		let i = r.role === "collaborator" || n.role === "collaborator" || Pt.has(n.attempt?.trigger?.kind ?? "");
		l.push({
			from: r.id,
			to: n.id,
			state: It(r, n, r.step === "run" && n.step === "run" && !i),
			...i ? { call: !0 } : {}
		});
	}
	return {
		nodes: o,
		edges: l
	};
}
var Pt = /* @__PURE__ */ new Set([
	"mention",
	"reassign",
	"wakeup",
	"other",
	"feedback"
]);
function Ft(e, t, n) {
	let r = e[t], i = e.slice(0, t).reverse(), a = i.find((e) => e.role !== "collaborator") ?? null;
	if (r.step !== "run") return a;
	let o = r.attempt?.trigger?.by_agent_id;
	if (o && o !== n) {
		let e = i.find((e) => e.step === "run" && e.attempt?.agent_id === o);
		if (e) return e;
	}
	return r.role === "collaborator" ? i.find((e) => e.step === "run" && e.role !== "collaborator") ?? a : a;
}
function It(e, t, n) {
	return n ? "retry" : t.state === "stalled" ? "broken" : e.state === "failed" || t.state === "failed" ? "fail" : ["active", "running"].includes(t.state) ? "active" : [
		"done",
		"completed",
		"cancelled"
	].includes(e.state) && !["waiting", "skipped"].includes(t.state) ? "done" : "pending";
}
function Lt(e) {
	let t = e.reduce((e, t, n) => t.step === "run" && t.role !== "collaborator" ? n : e, 0);
	return (e.find((e) => [
		"active",
		"running",
		"stalled"
	].includes(e.state)) ?? e.slice(t).reverse().find((e) => e.state === "failed" || e.state === "cancelled") ?? e.find((e) => e.state === "waiting") ?? e.at(-1))?.id ?? null;
}
var Rt = (e, t) => e.status_code === "retrying" && t.filter((e) => e.step === "run").length === 1;
function zt(e) {
	if (!e) return {
		device: null,
		executor: null
	};
	let t = /^(.+?) \((.+)\)$/.exec(e.name ?? "");
	return {
		device: e.device_name || t?.[2] || e.name || e.id || null,
		executor: t?.[1] ?? null
	};
}
function Bt(e) {
	let { device: t, executor: n } = zt(e), r = t || e.id.slice(0, 8);
	return n ? `${r} · ${n}` : r;
}
function Vt(e, t, n, r) {
	let i = e, a = r.right - (n.right - 40);
	a > 0 && (i = Math.min(t, e + a));
	let o = r.left - (i - e) - n.left, s = 52 + Math.min(40, i);
	return o < s && (i = Math.max(0, i - (s - o))), Math.round(i);
}
function Ht(e, t, n, r, i) {
	if (e <= 0) return e;
	let a = (e) => e + 52 + Math.min(40, e) + 8, o = r.find((t) => t.l < a(e) && t.r > e + 52 + 8);
	if (!o) return e;
	let s = (e) => Math.max(0, Math.min(t, Math.round(e.l - 52 - 40 - 8))), c = s(o);
	if (i.r <= c + n - (c >= t ? 0 : 40)) return c;
	let l = r.find((e) => e.l >= o.r);
	return l ? Math.max(e, s(l)) : e;
}
var Ut = (e, t, n) => (t && e.some((e) => e.id === t) ? t : n ?? e[0]?.id) ?? null;
function Wt(e, t, n) {
	let r = e.attempt?.runtime_id;
	return e.step !== "run" || !r || r === n?.id ? n : t.find((e) => e.id === r) ?? {
		id: r,
		name: null,
		kind: "unknown",
		status: e.attempt?.runtime_status ?? null
	};
}
function Gt(e, t) {
	let n = e.agents.find((e) => e.id === t.agent.id), r = n?.runtime?.id, i = r ? e.runtimes.find((e) => e.id === r) : void 0;
	if (i) return i;
	if (n?.runtime) return n.runtime;
	let a = t.agent.runtime_kind;
	return a ? {
		id: "",
		name: null,
		kind: a,
		status: null
	} : null;
}
var J = (e, t) => (e + t) / 2;
function Kt(e, t) {
	let n = J(e.t, e.b), r = J(t.t, t.b), i = e.r, a = t.l - 5, o = J(e.r, t.l);
	if (Math.abs(r - n) < 1) return {
		d: `M ${i} ${n} H ${a}`,
		lx: o,
		ly: n - 7
	};
	let s = r > n ? 1 : -1, c = Math.max(0, Math.min(4, Math.abs(r - n) / 2, o - i, a - o));
	return {
		d: `M ${i} ${n} H ${o - c} Q ${o} ${n} ${o} ${n + s * c} V ${r - s * c} Q ${o} ${r} ${o + c} ${r} H ${a}`,
		lx: o,
		ly: J(n, r)
	};
}
function qt(e, t) {
	let n = J(e.l, e.r), r = J(t.t, t.b), i = t.l - 5, a = Math.max(0, Math.min(4, r - e.b, i - n));
	return {
		d: `M ${n} ${e.b} V ${r - a} Q ${n} ${r} ${n + a} ${r} H ${i}`,
		lx: J(n, i),
		ly: r - 7
	};
}
function Jt(e, t) {
	let n = J(e.l, e.r);
	return {
		d: `M ${n} ${e.b} V ${t.t - 5}`,
		lx: n,
		ly: J(e.b, t.t)
	};
}
function Yt(e, t, n = 22) {
	let r = J(e.l, e.r), i = J(t.l, t.r), a = Math.min(e.t, t.t) - n;
	return {
		d: `M ${r} ${e.t} V ${a + 4} Q ${r} ${a} ${r + 4} ${a} H ${i - 4} Q ${i} ${a} ${i} ${a + 4} V ${t.t - 5}`,
		lx: J(r, i),
		ly: a - 4
	};
}
function Xt(e, t, n = 22) {
	let r = J(e.t, e.b), i = J(t.t, t.b), a = Math.max(e.r, t.r) + n;
	return {
		d: `M ${e.r} ${r} H ${a - 4} Q ${a} ${r} ${a} ${r + 4} V ${i - 4} Q ${a} ${i} ${a - 4} ${i} H ${t.r + 5}`,
		lx: a + 4,
		ly: J(r, i)
	};
}
function Zt(e, t = 22) {
	let n = e.r - e.l;
	return Yt({
		...e,
		l: e.l,
		r: e.l + n * .6
	}, {
		...e,
		l: e.l + n * .4,
		r: e.r
	}, t);
}
var Qt = (e) => e.state === "waiting" || e.state === "skipped";
function $t(e, t) {
	return e.status_code === "needs_confirm" ? t.find((e) => e.step === "resume" && Qt(e))?.id ?? null : null;
}
var en = (e, t, n) => e.segments?.find((e) => t.startsWith(`s${e.step}:`))?.task ?? n;
function tn(e, t = []) {
	let n = () => ({
		...Nt(e),
		segments: null,
		missing: []
	});
	if (!e.flow) return n();
	let r = [], i = [], a = [], o = [];
	for (let n of e.flow.steps) {
		let s = n.ref === e.ref ? e : t.find((e) => e.ref === n.ref);
		if (!s) {
			o.push(n.step);
			continue;
		}
		let c = Nt(s), l = (e) => `s${n.step}:${e}`, u = a.at(-1), d = c.nodes.map((e) => ({
			...e,
			id: l(e.id)
		}));
		if (u && d.length) {
			let t = a.find((e) => e.ref === n.parent_ref) ?? u, o = r[t.first + t.count - 1], s = n.parent_ref === t.ref && ["done", "completed"].includes(o.state), c = e.flow.steps.find((e) => e.ref === n.parent_ref)?.step;
			i.push({
				from: o.id,
				to: d[0].id,
				state: s ? "done" : "pending",
				join: !0,
				...c ? { continues: c } : {},
				...t === u ? {} : { skip: !0 }
			});
		}
		a.push({
			ref: s.ref,
			step: n.step,
			title: s.title,
			task: s,
			first: r.length,
			count: d.length,
			current: s.ref === e.ref,
			yours: (() => {
				let e = $t(s, c.nodes);
				return e ? l(e) : null;
			})()
		}), r.push(...d), i.push(...c.edges.map((e) => ({
			...e,
			from: l(e.from),
			to: l(e.to)
		})));
	}
	return {
		nodes: r,
		edges: i,
		segments: a,
		missing: o
	};
}
var nn = (e) => e.map(() => "var(--ms-col)").join(" "), rn = (e, t) => t.map((t) => nn(e.slice(t.first, t.first + t.count))).join(" var(--ms-join) "), an = (e, t) => e + 2 + (t ? Math.max(0, t.filter((t) => t.first <= e).length - 1) : 0);
// src/drawerView.ts
function on(e, t) {
	return t ? "not_mine" : e ? "exit_full" : "close";
}
function sn(e, t) {
	return {
		label: t ? e.exitFullscreen : e.fullscreen,
		pressed: t
	};
}
var cn = (e) => e.map((e) => [
	e,
	e.scrollLeft,
	e.scrollTop
]);
function ln(e) {
	for (let [t, n, r] of e) t.scrollLeft = n, t.scrollTop = r;
}
// src/Shared.tsx
var Y = "/apps/agent-space-multica/api";
function un(e, t) {
	let n = t, r = typeof n?.status == "number" ? n.status : null, i = "";
	if (typeof n?.body == "string") try {
		let e = JSON.parse(n.body);
		i = String(e.code || e.error || "");
	} catch {
		i = "non_json_body";
	}
	else n?.message === "malformed" ? i = "malformed_board" : n?.name && (i = n.name);
	return i = i.replace(/\b(mul|mat|mdt)_[A-Za-z0-9_-]+/g, "$1_***").replace(/\s+/g, " ").slice(0, 80), {
		text: r ? `HTTP ${r}${i ? ` · ${i}` : ""}` : i || "network_error",
		hint: r === 404 ? e.backend.hint404 : r === 401 ? e.backend.hint401 : r === 403 ? e.backend.hint403 : r === 502 || r === 503 ? e.backend.hint503 : i === "malformed_board" ? e.backend.hintMalformed : e.backend.hintOther
	};
}
function dn(e) {
	let t = e;
	if (t && typeof t.body == "string") try {
		return JSON.parse(t.body).error;
	} catch {
		return;
	}
}
var fn = (e, t) => e.paren(e.friendly(dn(t)), un(e, t).text), pn = () => /* @__PURE__ */ f("svg", {
	viewBox: "0 0 16 16",
	"aria-hidden": "true",
	children: /* @__PURE__ */ f("path", { d: "M4 4 L12 12 M12 4 L4 12" })
}), mn = () => /* @__PURE__ */ f("svg", {
	viewBox: "0 0 16 16",
	"aria-hidden": "true",
	children: /* @__PURE__ */ f("path", { d: "M3 6 V3 H6 M10 3 H13 V6 M13 10 V13 H10 M6 13 H3 V10" })
}), hn = () => /* @__PURE__ */ f("svg", {
	viewBox: "0 0 16 16",
	"aria-hidden": "true",
	children: /* @__PURE__ */ f("path", { d: "M6 3 V6 H3 M13 6 H10 V3 M10 13 V10 H13 M3 10 H6 V13" })
});
function gn({ labelId: e, eyebrow: t, title: i, aside: s, hidden: c, expandable: l, onClose: u, children: d }) {
	let m = q(), h = a(null), [g, _] = o(!1), v = a([]), y = a(!1);
	n(() => {
		c && _(!1);
	}, [c]), r(() => {
		y.current && (y.current = !1, ln(v.current));
	}, [g]);
	let b = () => {
		g || (v.current = cn([...h.current?.querySelectorAll(".ms-drawer__body, .ms-lanes__scroll") ?? []])), y.current = !0, _(!g);
	};
	n(() => {
		c || h.current?.focus({ preventScroll: !0 });
	}, [e, c]), n(() => {
		if (c) return;
		let e = (e) => {
			if (e.key !== "Escape") return;
			let t = on(g, !!document.querySelector(".ms-dialog, .ms-dw, .ms-lanes__detail[data-open=\"true\"]"));
			t === "exit_full" ? (e.preventDefault(), b()) : t === "close" && u();
		};
		return window.addEventListener("keydown", e), () => window.removeEventListener("keydown", e);
	}, [
		u,
		c,
		g
	]);
	let x = sn(m.launch, g);
	return /* @__PURE__ */ p("aside", {
		ref: h,
		tabIndex: -1,
		className: "ms-drawer",
		"data-full": l && g ? "true" : void 0,
		role: "dialog",
		"aria-modal": "false",
		"aria-labelledby": e,
		hidden: c,
		children: [/* @__PURE__ */ p("header", {
			className: "ms-drawer__head",
			children: [
				/* @__PURE__ */ p("div", {
					className: "ms-drawer__title",
					children: [t && /* @__PURE__ */ f("p", {
						className: "ms-eyebrow",
						children: t
					}), /* @__PURE__ */ f("h2", {
						id: e,
						children: i
					})]
				}),
				s,
				l && /* @__PURE__ */ f("button", {
					type: "button",
					className: "ms-icon-button",
					onClick: b,
					"aria-label": x.label,
					"aria-pressed": x.pressed,
					title: x.label,
					children: f(g ? hn : mn, {})
				}),
				/* @__PURE__ */ f("button", {
					type: "button",
					className: "ms-icon-button",
					onClick: u,
					"aria-label": m.launch.close,
					children: /* @__PURE__ */ f(pn, {})
				})
			]
		}), /* @__PURE__ */ f("div", {
			className: "ms-drawer__body",
			children: d
		})]
	});
}
function _n({ title: e, body: t, yes: r, danger: i, onYes: o, onNo: s }) {
	let c = q(), l = a(null);
	return n(() => {
		l.current?.focus();
	}, []), n(() => {
		let e = (e) => {
			e.key === "Escape" && (e.preventDefault(), s());
		};
		return window.addEventListener("keydown", e), () => window.removeEventListener("keydown", e);
	}, [s]), /* @__PURE__ */ f("div", {
		className: "ms-dialog",
		role: "presentation",
		onClick: (e) => {
			e.target === e.currentTarget && s();
		},
		children: /* @__PURE__ */ p("div", {
			className: "ms-dialog__box",
			role: "alertdialog",
			"aria-modal": "true",
			"aria-labelledby": "ms-dialog-title",
			"aria-describedby": "ms-dialog-body",
			children: [
				/* @__PURE__ */ f("h2", {
					id: "ms-dialog-title",
					children: e
				}),
				/* @__PURE__ */ f("p", {
					id: "ms-dialog-body",
					children: t
				}),
				/* @__PURE__ */ p("div", {
					className: "ms-actions",
					children: [/* @__PURE__ */ f("button", {
						type: "button",
						className: `ms-button ${i ? "ms-button--danger" : "ms-button--primary"}`,
						onClick: o,
						children: r
					}), /* @__PURE__ */ f("button", {
						ref: l,
						type: "button",
						className: "ms-button",
						onClick: s,
						children: c.confirm.keep
					})]
				})
			]
		})
	});
}
var vn = (e) => e.flatMap((e) => e.state === "ready" && e.staged ? [e.staged.stage_id] : []), yn = (e) => e.some((e) => e.state === "uploading"), bn = {
	uploading: "pending",
	ready: "downloaded",
	failed: "rejected"
}, xn = 0;
function Sn({ files: e, onChange: t, agentcore: n = !1 }) {
	let r = l(), i = q(), s = i.attachments, c = a(null), [u, m] = o(!1), h = r.request, g = (n) => {
		if (!n || !h) return;
		let a = e.filter((e) => e.state !== "failed"), o = [];
		for (let e of Array.from(n)) {
			let n = `pick-${++xn}`, s = Qe(e, a);
			if (s) {
				o.push({
					key: n,
					name: e.name,
					size: e.size,
					state: "failed",
					why: i.friendly(s)
				});
				continue;
			}
			a.push(e), o.push({
				key: n,
				name: e.name,
				size: e.size,
				state: "uploading"
			});
			let c = (e) => t((t) => t.map((t) => t.key === n ? {
				...t,
				...e
			} : t));
			h.call(r, `${Y}/files/stage?name=${encodeURIComponent(e.name)}`, {
				method: "POST",
				body: e,
				headers: { "Content-Type": "application/octet-stream" }
			}).then((e) => c({
				state: "ready",
				staged: e,
				name: e.name
			})).catch((e) => c({
				state: "failed",
				why: fn(i, e)
			}));
		}
		t((e) => [...e, ...o]);
	}, _ = (e) => t((t) => t.filter((t) => t.key !== e));
	return /* @__PURE__ */ p("fieldset", {
		className: "ms-attach",
		"data-over": u || void 0,
		children: [/* @__PURE__ */ f("legend", { children: s.label }), h ? /* @__PURE__ */ p(d, { children: [
			/* @__PURE__ */ p("div", {
				className: "ms-attach__zone",
				onDragOver: (e) => {
					e.preventDefault(), m(!0);
				},
				onDragLeave: () => m(!1),
				onDrop: (e) => {
					e.preventDefault(), m(!1), g(e.dataTransfer.files);
				},
				children: [
					/* @__PURE__ */ f("button", {
						type: "button",
						className: "ms-button ms-button--small",
						onClick: () => c.current?.click(),
						children: s.add
					}),
					/* @__PURE__ */ f("span", {
						className: "ms-muted",
						children: s.drop
					}),
					/* @__PURE__ */ f("input", {
						ref: c,
						type: "file",
						multiple: !0,
						accept: Xe,
						hidden: !0,
						onChange: (e) => {
							g(e.target.files), e.target.value = "";
						}
					})
				]
			}),
			/* @__PURE__ */ p("small", {
				className: "ms-muted",
				children: [
					s.limits,
					" ",
					s.noDelete
				]
			}),
			e.length > 0 && /* @__PURE__ */ f("ul", {
				className: "ms-files",
				children: e.map((e) => /* @__PURE__ */ p("li", {
					className: "ms-file",
					"data-state": bn[e.state],
					children: [
						/* @__PURE__ */ p("div", {
							className: "ms-file__head",
							children: [/* @__PURE__ */ f("span", {
								className: "ms-file__name",
								children: e.name
							}), /* @__PURE__ */ f("button", {
								type: "button",
								className: "ms-icon-button",
								"aria-label": s.remove(e.name),
								title: s.remove(e.name),
								onClick: () => _(e.key),
								children: /* @__PURE__ */ f(pn, {})
							})]
						}),
						/* @__PURE__ */ p("div", {
							className: "ms-file__meta",
							children: [/* @__PURE__ */ f("span", { children: et(e.size) }), e.state !== "failed" && /* @__PURE__ */ f("span", { children: e.state === "ready" ? s.ready : s.uploading })]
						}),
						e.why && /* @__PURE__ */ f("p", {
							className: "ms-file__why",
							role: "alert",
							children: e.why
						})
					]
				}, e.key))
			}),
			e.length > 0 && /* @__PURE__ */ f("p", {
				className: "ms-muted ms-attach__when",
				children: s.when
			}),
			n && e.length > 0 && /* @__PURE__ */ f("p", {
				className: "ms-callout ms-callout--warn",
				children: s.agentcore
			})
		] }) : /* @__PURE__ */ f("p", {
			className: "ms-muted",
			children: s.unsupported
		})]
	});
}
function Cn({ task: e, agentcore: t = !1, onSend: r, onNo: i }) {
	let s = q(), c = s.feedback, [l, u] = o(""), [d, m] = o([]), h = a(null);
	n(() => {
		h.current?.focus();
	}, []), n(() => {
		let e = (e) => {
			e.key === "Escape" && (e.preventDefault(), i());
		};
		return window.addEventListener("keydown", e), () => window.removeEventListener("keydown", e);
	}, [i]);
	let g = e.feedback, v = x(l), y = l && v ? v === "mention_not_allowed" ? c.noMention : s.friendly(v) : null, S = e.multica?.identifier || e.title;
	return /* @__PURE__ */ f("div", {
		className: "ms-dialog",
		role: "presentation",
		onClick: (e) => {
			e.target === e.currentTarget && i();
		},
		children: /* @__PURE__ */ p("div", {
			className: "ms-dialog__box ms-feedback",
			role: "dialog",
			"aria-modal": "true",
			"aria-labelledby": "ms-feedback-title",
			"aria-describedby": "ms-feedback-to",
			children: [
				/* @__PURE__ */ f("h2", {
					id: "ms-feedback-title",
					children: c.title
				}),
				/* @__PURE__ */ p("p", {
					id: "ms-feedback-to",
					children: [c.to(e.agent.name || e.agent.id, S), g ? ` ${c.starts(_(g))}` : ""]
				}),
				/* @__PURE__ */ p("label", {
					className: "ms-form ms-feedback__field",
					htmlFor: "ms-feedback-text",
					children: [
						/* @__PURE__ */ f("span", { children: c.label }),
						/* @__PURE__ */ f("textarea", {
							id: "ms-feedback-text",
							ref: h,
							rows: 6,
							maxLength: b,
							value: l,
							onChange: (e) => u(e.target.value),
							"aria-invalid": !!y || void 0,
							"aria-describedby": "ms-feedback-help"
						}),
						/* @__PURE__ */ p("small", {
							id: "ms-feedback-help",
							"data-warn": !!y || void 0,
							children: [
								y ?? c.help,
								" ",
								/* @__PURE__ */ f("span", {
									className: "ms-muted",
									children: c.count(l.length, b)
								})
							]
						})
					]
				}),
				/* @__PURE__ */ f(Sn, {
					files: d,
					onChange: m,
					agentcore: t
				}),
				g?.many_tasks && /* @__PURE__ */ f("p", {
					className: "ms-callout ms-callout--warn",
					children: c.many(g.task_count)
				}),
				t && /* @__PURE__ */ f("p", {
					className: "ms-callout ms-callout--warn",
					children: c.agentcore
				}),
				/* @__PURE__ */ f("p", {
					className: "ms-result__label",
					children: c.happens
				}),
				/* @__PURE__ */ f("ul", {
					className: "ms-feedback__list",
					children: c.consequences.map((e) => /* @__PURE__ */ f("li", { children: e }, e))
				}),
				/* @__PURE__ */ p("div", {
					className: "ms-actions",
					children: [/* @__PURE__ */ f("button", {
						type: "button",
						className: "ms-button ms-button--primary",
						disabled: !!v || yn(d),
						title: yn(d) ? s.attachments.busy : void 0,
						onClick: () => r(l, vn(d)),
						children: c.send
					}), /* @__PURE__ */ f("button", {
						type: "button",
						className: "ms-button",
						onClick: i,
						children: c.cancel
					})]
				})
			]
		})
	});
}
var wn = (e) => e.runtime?.status === "online", Tn = (e, t) => t && t !== "unknown" ? e.agents.kinds[t] ?? t : null;
function En({ runtime: e }) {
	let t = q();
	if (!e) return /* @__PURE__ */ f("span", {
		className: "ms-rtchip",
		children: t.flow.envUnknown
	});
	let n = e.kind || "unknown";
	return /* @__PURE__ */ p("span", {
		className: "ms-rtchip",
		"data-online": e.status === "online",
		children: [
			/* @__PURE__ */ f("span", {
				className: "ms-kind",
				"data-kind": n,
				"aria-hidden": "true",
				children: t.agents.kindIcons[n] ?? "?"
			}),
			/* @__PURE__ */ p("span", {
				className: "ms-sr",
				children: [t.agents.kinds[n] ?? n, ": "]
			}),
			Bt(e)
		]
	});
}
function Dn(e, t) {
	if (wn(t)) return null;
	let n = t.runtime ? zt(t.runtime).device || t.runtime.id.slice(0, 8) : null;
	return t.runtime?.status === "offline" && n ? e.agents.offlineWhy(n) : e.agents.statusUnknownWhy;
}
function On({ runtime: e }) {
	let t = q(), n = W(e), r = n.failure ? t.model.failures[n.failure] ?? n.failure : null, i = n.invoke === "ok" ? t.model.invokeOk(t.ago(n.at)) : n.invoke === "fail" ? t.model.invokeFail(r) : t.model.invokeUnchecked;
	return !n.model && n.auth === "unknown" && n.invoke === "unchecked" ? /* @__PURE__ */ f("small", {
		className: "ms-model",
		"data-invoke": "unchecked",
		children: t.model.allUnknown
	}) : /* @__PURE__ */ p("small", {
		className: "ms-model",
		"data-invoke": n.invoke,
		children: [
			/* @__PURE__ */ f("span", { children: n.model ? t.model.modelIs(n.model) : t.model.modelUnknown }),
			" · ",
			/* @__PURE__ */ f("span", { children: t.model.authIs(t.model.auth[n.auth] ?? n.auth) }),
			" · ",
			/* @__PURE__ */ f("span", { children: i })
		]
	});
}
function kn({ runtimes: e }) {
	let t = q(), n = e.filter((e) => {
		let t = W(e);
		return t.invoke === "unchecked" || t.auth === "unknown";
	}), r = [...new Set(n.map((e) => e.kind === "personal_device" ? "device" : "cloud"))];
	return /* @__PURE__ */ f(d, { children: r.map((e) => /* @__PURE__ */ f("p", {
		className: "ms-model__how",
		children: t.model.howToCheck[e]
	}, e)) });
}
function An({ runtime: e }) {
	let t = q(), n = W(e);
	return n.invoke !== "unchecked" && n.auth !== "unknown" ? null : /* @__PURE__ */ p("details", {
		className: "ms-model__check",
		children: [/* @__PURE__ */ f("summary", { children: t.model.howToCheckTitle }), /* @__PURE__ */ f("p", { children: t.model.howToCheck[e.kind === "personal_device" ? "device" : "cloud"] })]
	});
}
function jn({ board: e, onConnect: t, onPrepare: n, onNew: r, onLaunch: i }) {
	let a = q(), { done: o, next: s } = fe(e), c = pe(a, e), l = [
		{
			key: "connect",
			label: a.setup.connect,
			isDone: o.connect,
			act: t,
			cta: a.off.existingCta,
			detail: c.connect
		},
		{
			key: "runtime",
			label: a.setup.runtime,
			isDone: o.runtime,
			act: n,
			cta: a.flowA.cta,
			detail: c.runtime
		},
		{
			key: "agent",
			label: a.setup.agent,
			isDone: o.agent,
			act: r,
			cta: a.flowB.cta,
			detail: c.agent
		}
	];
	return i && l.push({
		key: "launch",
		label: a.setup.launch,
		isDone: !1,
		act: i,
		cta: a.empty.cta,
		detail: a.setup.launchTodo
	}), /* @__PURE__ */ p("section", {
		className: "ms-card ms-setup",
		"aria-labelledby": "ms-setup-title",
		children: [/* @__PURE__ */ f("h2", {
			id: "ms-setup-title",
			className: "ms-card__title",
			children: a.setup.title
		}), /* @__PURE__ */ f("ol", {
			className: "ms-setup__list",
			children: l.map((e, t) => {
				let n = e.isDone ? "done" : e.key === s ? "now" : "later";
				return /* @__PURE__ */ p("li", {
					"data-state": n,
					"aria-current": n === "now" ? "step" : void 0,
					children: [
						/* @__PURE__ */ f("span", {
							className: "ms-setup__n",
							"aria-hidden": "true",
							children: n === "done" ? "✓" : t + 1
						}),
						/* @__PURE__ */ p("span", {
							className: "ms-setup__text",
							children: [/* @__PURE__ */ p("strong", { children: [e.label, /* @__PURE__ */ p("span", {
								className: "ms-sr",
								children: [
									" (",
									a.setup.states[n],
									")"
								]
							})] }), /* @__PURE__ */ f("small", { children: e.detail })]
						}),
						n === "now" && e.act && /* @__PURE__ */ f("button", {
							type: "button",
							className: "ms-button ms-button--primary",
							onClick: (t) => e.act(t.currentTarget),
							children: e.cta
						})
					]
				}, e.key);
			})
		})]
	});
}
function Mn({ onConnect: e }) {
	let t = q();
	return /* @__PURE__ */ p("div", {
		className: "ms-callout ms-connect-first",
		role: "status",
		children: [/* @__PURE__ */ f("p", { children: t.wiz.connectFirst }), /* @__PURE__ */ f("div", {
			className: "ms-actions",
			children: /* @__PURE__ */ f("button", {
				type: "button",
				className: "ms-button ms-button--primary",
				onClick: e,
				children: t.off.existingCta
			})
		})]
	});
}
var Nn = (e) => e.connection.status === "not_connected";
function Pn({ board: e, busy: t, onSync: n, onConnect: r }) {
	let i = q();
	if (Nn(e)) return /* @__PURE__ */ f(Mn, { onConnect: r });
	let a = e.links.new_agent_reason;
	return /* @__PURE__ */ p("div", {
		className: "ms-callout ms-callout--warn",
		children: [
			/* @__PURE__ */ f("p", { children: a && i.wiz.linkReasons[a] || i.wiz.noLink }),
			a === "workspace_slug_unknown" && /* @__PURE__ */ f("div", {
				className: "ms-actions",
				children: /* @__PURE__ */ f("button", {
					type: "button",
					className: "ms-button ms-button--small",
					disabled: t,
					onClick: n,
					children: i.wiz.syncFirst
				})
			}),
			a === "web_url_unknown" && /* @__PURE__ */ f("div", {
				className: "ms-actions",
				children: /* @__PURE__ */ f("button", {
					type: "button",
					className: "ms-button ms-button--small",
					onClick: r,
					children: i.wiz.openConnection
				})
			})
		]
	});
}
function Fn({ show: e, onFix: t }) {
	let n = q();
	return e ? /* @__PURE__ */ p("small", {
		className: "ms-weburl-note",
		children: [n.connect.webUrlLinkHint, t && /* @__PURE__ */ p(d, { children: [" ", /* @__PURE__ */ f("button", {
			type: "button",
			className: "ms-link",
			onClick: t,
			children: n.connect.webUrlFix
		})] })]
	}) : null;
}
var In = (e, t) => {
	let n = We(t);
	return n !== null && n < 60 ? e.sync.secondsAgo(n) : e.ago(t ?? null);
}, Ln = {
	done: "ok",
	completed: "ok",
	active: "run",
	running: "run",
	waiting: "idle",
	skipped: "idle",
	cancelled: "idle",
	failed: "fail",
	stalled: "warn"
};
function X({ name: e, children: t }) {
	return /* @__PURE__ */ p("div", {
		className: "ms-fact",
		children: [/* @__PURE__ */ f("dt", { children: e }), /* @__PURE__ */ f("dd", { children: t ?? "—" })]
	});
}
function Rn(e, t) {
	let n = t?.kind && t.kind !== "unknown" ? e.agents.kinds[t.kind] ?? t.kind : null;
	return !t || !t.name && !t.id ? {
		name: e.flow.envUnknown,
		kind: n
	} : {
		name: t.name || t.id,
		kind: n
	};
}
var zn = (e) => Rn(q(), e);
function Bn(e, t, n, r, i) {
	let a = Rn(e, r), o = M(n), s = o ? o.via === "bot" ? e.launchedBot(o.name) : e.launchedApp : null, { device: c, executor: l } = zt(r), u = t.role === "collaborator", d = t.attempt?.trigger, f = d && (u || [
		"mention",
		"reassign",
		"wakeup",
		"other"
	].includes(d.kind)) && e.flow.trigger(d.kind, d.by_name) || null, p = t.step === "run" ? u ? e.flow.collabKind(t.attemptNo ?? 1) : e.flow.runKind(t.attemptNo ?? 1, l) : e.flow.kinds[t.step] ?? t.step, m = null, h = null;
	if (t.step === "local") {
		let e = I(n);
		m = e ?? s, h = e ? s : null;
	} else if (t.step === "issue") m = n.multica.identifier || null;
	else if (t.step === "dispatch") m = n.agent.name || null;
	else if (t.step === "run") m = u && t.attempt?.agent_name || c, h = d?.kind === "feedback" ? e.feedback.trigger : f ?? (u ? null : a.kind);
	else if (t.step === "feedback") m = n.agent.name || null;
	else if (t.step === "conclusion") {
		let r = A(n);
		m = r ? `${e.flow.fields.commit} ${r.slice(0, 7)}` : t.state === "failed" ? e.failureText(n.status_code === "failed" ? n.failure_code ?? t.note : t.note).why : null;
	} else if (t.step === "resume" && t.state === "done") {
		let r = de(t.note, n.bot_pickup);
		m = r ? e.flow.resumedBy[r.via] : null;
	} else i && (m = e.flow.yourTurnTitle);
	return {
		kind: p,
		title: m,
		sub: h
	};
}
function Vn({ node: t, task: n, runtime: r, status: i, current: a, yourTurn: o }) {
	let s = q(), { kind: c, title: l, sub: u } = Bn(s, t, n, r, o);
	return /* @__PURE__ */ p(d, { children: [
		a && /* @__PURE__ */ f("span", {
			className: "ms-lnode__now",
			children: o ? s.flow.yourTurn : s.flow.current
		}),
		/* @__PURE__ */ f("span", {
			className: "ms-lnode__top",
			children: /* @__PURE__ */ f("span", {
				className: "ms-lnode__kind",
				children: l ? c.split(" · ").map((t, n, r) => n < r.length - 1 ? /* @__PURE__ */ p(e, { children: [/* @__PURE__ */ p("span", {
					className: "ms-lnode__seg",
					children: [t, " ·"]
				}), " "] }, n) : /* @__PURE__ */ f("span", {
					className: "ms-lnode__seg",
					children: t
				}, n)) : ""
			})
		}),
		/* @__PURE__ */ f("strong", {
			className: "ms-lnode__label",
			children: l ?? c
		}),
		u && /* @__PURE__ */ f("small", { children: u }),
		/* @__PURE__ */ p("span", {
			className: "ms-lnode__foot",
			children: [i, t.at && !Qt(t) && /* @__PURE__ */ f("small", {
				className: "ms-lnode__time",
				children: s.ago(t.at)
			})]
		}),
		t.step === "run" && t.attempt?.feedback_round && t.attempt.task_id ? /* @__PURE__ */ f(Wn, { taskId: t.attempt.task_id }) : null
	] });
}
function Hn(e) {
	let t = l(), r = s(pt, mt), [i, a] = o(() => e ? ut(e) : null);
	return n(() => {
		if (!e) {
			a(null);
			return;
		}
		let n = ut(e);
		if (a(n), n) return;
		let r = !0;
		return dt((e) => t.get(e, { redirect: "error" }), Y, e).then((e) => {
			r && a(e);
		}), () => {
			r = !1;
		};
	}, [
		t,
		e,
		r
	]), i;
}
function Un({ task: e }) {
	let t = q(), n = R(e.multica.issue_url), r = e.multica.identifier;
	return n ? /* @__PURE__ */ p(d, { children: [" ", /* @__PURE__ */ f("a", {
		className: "ms-link",
		href: n,
		target: "_blank",
		rel: "noopener noreferrer",
		children: r ? `${t.feedback.openIssue(r)} ↗` : t.actions.open_multica
	})] }) : null;
}
function Wn({ taskId: e }) {
	let t = q(), n = Hn(e), r = n === void 0 ? t.feedback.excerptLoading : n === null ? t.feedback.excerptUnavailable : `“${ht(n.text)}”`;
	return /* @__PURE__ */ f("small", {
		className: "ms-lnode__words",
		"data-state": n === void 0 ? "loading" : n === null ? "unavailable" : "ready",
		title: n ? ht(n.text, 200) : void 0,
		children: r
	});
}
function Gn({ task: e, taskId: t }) {
	let n = q(), r = Hn(t);
	return r === void 0 ? /* @__PURE__ */ f("p", {
		className: "ms-muted",
		role: "status",
		children: n.feedback.textLoading
	}) : r === null ? /* @__PURE__ */ p("p", {
		className: "ms-muted",
		children: [n.feedback.textUnavailable, /* @__PURE__ */ f(Un, { task: e })]
	}) : /* @__PURE__ */ p("div", { children: [
		/* @__PURE__ */ f("p", {
			className: "ms-result__label",
			children: n.feedback.textLabel
		}),
		/* @__PURE__ */ f("div", {
			className: "ms-result__text",
			children: r.text
		}),
		r.truncated && /* @__PURE__ */ f("p", {
			className: "ms-muted",
			children: n.feedback.textTruncated
		})
	] });
}
function Kn({ node: e, task: t, runtime: n }) {
	let r = q(), i = zn(n), a = M(t), o = r.flow.fields, s = e.at ? /* @__PURE__ */ f(X, {
		name: o.at,
		children: r.dateTime(e.at)
	}) : null;
	if (e.step === "resume" && e.state === "waiting" && t.status_code === "needs_confirm") return /* @__PURE__ */ f("p", {
		className: "ms-muted",
		children: r.flow.yourTurnDetail
	});
	if (["waiting", "skipped"].includes(e.state) && e.step !== "run") return /* @__PURE__ */ f(d, { children: /* @__PURE__ */ f("p", {
		className: "ms-muted",
		children: e.state === "skipped" && e.note ? r.reasonText(e.note) : r.flow.notReached
	}) });
	if (e.step === "feedback") return /* @__PURE__ */ p(d, { children: [
		/* @__PURE__ */ f("p", {
			className: "ms-muted",
			children: r.feedback.nodeNote(t.attempts?.find((t) => t.task_id === e.taskId)?.feedback_round ?? (Number(e.id.split(":")[1]) || 1))
		}),
		/* @__PURE__ */ f(Gn, {
			task: t,
			taskId: e.taskId
		}),
		/* @__PURE__ */ f("dl", {
			className: "ms-facts",
			children: s
		})
	] });
	if (e.step === "local") return /* @__PURE__ */ p("dl", {
		className: "ms-facts",
		children: [
			I(t) && /* @__PURE__ */ f(X, {
				name: o.localStep,
				children: I(t)
			}),
			a && /* @__PURE__ */ f(X, {
				name: o.launchedBy,
				children: a.via === "bot" ? r.launchedBot(a.name) : r.launchedApp
			}),
			/* @__PURE__ */ f(X, {
				name: o.ref,
				children: /* @__PURE__ */ p("span", {
					className: "ms-id",
					children: [/* @__PURE__ */ f("code", { children: t.ref.slice(0, 8) }), /* @__PURE__ */ f(Z, { value: t.ref })]
				})
			}),
			s
		]
	});
	if (e.step === "issue") return /* @__PURE__ */ p("dl", {
		className: "ms-facts",
		children: [
			/* @__PURE__ */ f(X, {
				name: o.issue,
				children: t.multica.identifier ? /* @__PURE__ */ p("span", {
					className: "ms-id",
					children: [/* @__PURE__ */ f("code", { children: t.multica.identifier }), /* @__PURE__ */ f(Z, { value: t.multica.identifier })]
				}) : "—"
			}),
			R(t.multica.issue_url) && /* @__PURE__ */ f(X, {
				name: "",
				children: /* @__PURE__ */ f("a", {
					className: "ms-link",
					href: R(t.multica.issue_url),
					target: "_blank",
					rel: "noopener noreferrer",
					children: r.actions.open_multica
				})
			}),
			s
		]
	});
	if (e.step === "dispatch") return /* @__PURE__ */ p("dl", {
		className: "ms-facts",
		children: [
			/* @__PURE__ */ f(X, {
				name: o.agent,
				children: t.agent.name || t.agent.id.slice(0, 8)
			}),
			/* @__PURE__ */ p(X, {
				name: o.runtime,
				children: [i.name, i.kind ? ` · ${i.kind}` : ""]
			}),
			s
		]
	});
	if (e.step === "run") {
		let a = e.attempt, s = a?.trigger && a.trigger.kind !== "assign" ? r.flow.trigger(a.trigger.kind, a.trigger.by_name) : "";
		return /* @__PURE__ */ p(d, { children: [
			e.role === "collaborator" && /* @__PURE__ */ f("p", {
				className: "ms-muted",
				children: r.flow.collabNote
			}),
			/* @__PURE__ */ p("dl", {
				className: "ms-facts",
				children: [
					e.role === "collaborator" && /* @__PURE__ */ f(X, {
						name: o.agent,
						children: a?.agent_name || a?.agent_id?.slice(0, 8) || "—"
					}),
					s && /* @__PURE__ */ f(X, {
						name: r.flow.triggerLabel,
						children: s
					}),
					/* @__PURE__ */ f(X, {
						name: o.runtime,
						children: i.name
					}),
					i.kind && /* @__PURE__ */ f(X, {
						name: o.kind,
						children: i.kind
					}),
					n?.device_name && /* @__PURE__ */ f(X, {
						name: o.device,
						children: /* @__PURE__ */ f("code", { children: n.device_name })
					}),
					/* @__PURE__ */ f(X, {
						name: o.runtimeStatus,
						children: a?.runtime_status ?? n?.status ?? "—"
					}),
					/* @__PURE__ */ f(X, {
						name: o.state,
						children: r.flow.states[e.state] ?? e.state
					}),
					(a?.started_at ?? e.at) && /* @__PURE__ */ f(X, {
						name: o.started,
						children: r.dateTime(a?.started_at ?? e.at)
					}),
					a?.completed_at && /* @__PURE__ */ f(X, {
						name: o.ended,
						children: r.dateTime(a.completed_at)
					}),
					e.note && e.state !== "running" && e.note !== "online" && /* @__PURE__ */ p(X, {
						name: o.failure,
						children: [
							r.failureText(e.note).why,
							" ",
							/* @__PURE__ */ f("code", { children: e.note })
						]
					}),
					a?.superseded_by && /* @__PURE__ */ f(X, {
						name: o.superseded,
						children: /* @__PURE__ */ f("code", { children: a.superseded_by.slice(0, 8) })
					}),
					v(t, a?.task_id) && /* @__PURE__ */ f(X, {
						name: o.state,
						children: r.feedback.retired
					}),
					a?.feedback_round ? /* @__PURE__ */ f(X, {
						name: o.state,
						children: qn(r, t, a.feedback_round, a.task_id, e.state)
					}) : null,
					a?.task_id && /* @__PURE__ */ f(X, {
						name: o.task,
						children: /* @__PURE__ */ p("span", {
							className: "ms-id",
							children: [/* @__PURE__ */ f("code", { children: a.task_id.slice(0, 8) }), /* @__PURE__ */ f(Z, { value: a.task_id })]
						})
					})
				]
			}),
			a?.feedback_round && a.task_id ? /* @__PURE__ */ f(Gn, {
				task: t,
				taskId: a.task_id
			}) : null,
			a?.messages.length ? /* @__PURE__ */ p(d, { children: [/* @__PURE__ */ f("p", {
				className: "ms-result__label",
				children: o.messages
			}), /* @__PURE__ */ f("ul", {
				className: "ms-attempts__messages",
				children: a.messages.map((e) => /* @__PURE__ */ p("li", { children: [
					/* @__PURE__ */ p("code", { children: [
						"#",
						e.seq,
						" ",
						e.type
					] }),
					" ",
					e.summary
				] }, e.seq))
			})] }) : null
		] });
	}
	if (e.step === "conclusion") {
		let n = A(t);
		return /* @__PURE__ */ p(d, { children: [/* @__PURE__ */ p("dl", {
			className: "ms-facts",
			children: [
				/* @__PURE__ */ f(X, {
					name: o.state,
					children: r.flow.states[e.state] ?? e.state
				}),
				n && /* @__PURE__ */ f(X, {
					name: o.commit,
					children: /* @__PURE__ */ p("span", {
						className: "ms-id",
						children: [/* @__PURE__ */ f("code", { children: n.slice(0, 12) }), /* @__PURE__ */ f(Z, { value: n })]
					})
				}),
				!!t.feedback?.retired_task_ids?.length && /* @__PURE__ */ f(X, {
					name: r.feedback.retired,
					children: t.feedback.retired_task_ids.map((e) => /* @__PURE__ */ p("code", { children: [e.slice(0, 8), " "] }, e))
				}),
				e.state === "failed" && (t.status_code === "failed" ? t.failure_code ?? e.note : e.note) && /* @__PURE__ */ f(X, {
					name: o.failure,
					children: r.failureText(t.status_code === "failed" ? t.failure_code ?? e.note : e.note).why
				}),
				s
			]
		}), /* @__PURE__ */ f("p", {
			className: "ms-muted",
			children: r.flow.resultAbove
		})] });
	}
	let c = de(e.note, t.bot_pickup);
	return /* @__PURE__ */ p("dl", {
		className: "ms-facts",
		children: [
			/* @__PURE__ */ f(X, {
				name: o.state,
				children: r.flow.states[e.state] ?? e.state
			}),
			c && /* @__PURE__ */ f(X, {
				name: o.resumeRef,
				children: r.flow.resumedBy[c.via]
			}),
			c?.ref && /* @__PURE__ */ f(X, {
				name: r.flow.resumeBotRef,
				children: /* @__PURE__ */ p("span", {
					className: "ms-id",
					children: [/* @__PURE__ */ f("code", { children: c.ref.length > 24 ? `${c.ref.slice(0, 24)}…` : c.ref }), /* @__PURE__ */ f(Z, { value: c.ref })]
				})
			}),
			s
		]
	});
}
function qn(e, t, n, r, i) {
	return i === "running" ? e.feedback.roundRunning(n) : t.status_code === "needs_confirm" && t.needs_user?.[0]?.final_task_id === r ? e.feedback.roundConfirm(n) : e.feedback.round(n);
}
var Jn = [];
function Yn({ task: e, runtime: s, runtimes: c = [], flowTasks: l = Jn, runtimeFor: u }) {
	let m = q(), h = i(() => tn(e, l), [e, l]), { nodes: g, edges: _, segments: v } = h, y = v?.find((e) => e.current) ?? null, b = i(() => y ? g.slice(y.first, y.first + y.count) : g, [y, g]), x = i(() => Lt(b), [b]), S = i(() => y ? y.yours : $t(e, g), [
		y,
		e,
		g
	]), w = i(() => new Set((v ?? []).map((e) => e.yours).filter(Boolean)).add(S ?? ""), [v, S]), E = i(() => Rt(e, b), [e, b]), D = i(() => v ? rn(g, v) : nn(g), [v, g]), O = v ? 2 : 0, k = i(() => Ot(g), [g]), A = (t) => en(h, t.id, e), j = (t) => {
		let n = A(t);
		return Wt(t, c, n === e ? s : u?.(n) ?? null);
	}, M = (e) => v?.find((t) => e.id.startsWith(`s${t.step}:`)) ?? null, N = a(null), P = a(null), [F, I] = o(null), [ee, L] = o(x), [R, te] = o([]), [z, re] = o({
		width: 0,
		height: 0
	}), ie = g.map((e) => `${e.id}:${e.state}`).join("|"), B = g.find((e) => e.id === F) ?? null, ae = t(() => {
		let e = N.current;
		if (!e) return;
		let t = e.getBoundingClientRect(), n = (n) => {
			let r = e.querySelector(`[data-lane-node="${CSS.escape(n)}"]`);
			if (!r) return null;
			let i = r.getBoundingClientRect();
			return {
				l: i.left - t.left,
				t: i.top - t.top,
				r: i.right - t.left,
				b: i.bottom - t.top
			};
		}, r = e.querySelector(".ms-lanes__linkrow")?.getBoundingClientRect(), i = r && r.height > 0 ? (r.top + r.bottom) / 2 - t.top : null, a = new Map(g.map((e, t) => [e.id, t])), o = [];
		for (let e of _) {
			let t = n(e.from), r = n(e.to);
			if (!t || !r) continue;
			let s = r.l >= t.r, c = e.join && e.skip, l = Math.abs((a.get(e.to) ?? 0) - (a.get(e.from) ?? 0)) > 1, u = c ? s && i !== null ? Yt(t, r, Math.min(t.t, r.t) - i) : Xt(t, r, 38) : e.state === "retry" ? s ? Yt(t, r) : Xt(t, r) : s ? e.call && r.t >= t.b ? qt(t, r) : Kt(t, r) : l ? Xt(t, r, 30) : Jt(t, r), d = e.state === "retry" ? m.flow.retry : e.join && e.continues && s ? m.flowGroup.continues(e.continues) : void 0, f = c && i !== null && s;
			o.push({
				key: `${e.from}>${e.to}`,
				d: u.d,
				state: e.state,
				join: e.join,
				label: d,
				...f ? { anchor: "end" } : {},
				lx: f ? (r.l + r.r) / 2 - 14 : u.lx,
				ly: f ? i - 4 : u.ly
			});
		}
		if (E) {
			let e = b.find((e) => e.step === "run"), t = e && n(e.id);
			if (t) {
				let e = Zt(t);
				o.push({
					key: "loop",
					d: e.d,
					state: "retry",
					label: m.flow.retrying,
					lx: e.lx,
					ly: e.ly
				});
			}
		}
		te(o), re({
			width: e.scrollWidth,
			height: e.scrollHeight
		});
	}, [
		_,
		E,
		g,
		b,
		m
	]), V = a(null), [oe, se] = o({
		left: !1,
		right: !1
	}), [ce, le] = o(0), H = t(() => {
		let e = V.current;
		if (!e) return;
		let t = e.getBoundingClientRect().left + 52 + 8;
		le(e.scrollLeft > 1 ? [...e.querySelectorAll("[data-lane-node]")].filter((e) => e.getBoundingClientRect().left < t).length : 0);
		let n = e.scrollLeft > 1, r = e.scrollLeft + e.clientWidth < e.scrollWidth - 1;
		e.style.setProperty("--ms-fade-left", `${Math.min(40, Math.round(e.scrollLeft))}px`), e.style.setProperty("--ms-fade-right", `${Math.min(40, Math.round(e.scrollWidth - e.clientWidth - e.scrollLeft))}px`), se((e) => e.left === n && e.right === r ? e : {
			left: n,
			right: r
		});
		let i = e.getBoundingClientRect().left + 52 + 8;
		for (let t of e.querySelectorAll("[data-flow-step]")) {
			let e = t.getBoundingClientRect();
			t.style.setProperty("--ms-step-room", e.left < i ? `${Math.max(0, Math.round(e.right - i - 8))}px` : "100%");
		}
	}, []);
	r(() => {
		ae(), H();
	}, [
		ie,
		ae,
		H
	]);
	let ue = a(null), de = a(!1);
	r(() => {
		let t = V.current;
		if (!t) return;
		if (ue.current !== e.ref) {
			let n = ue.current !== null;
			if (ue.current = e.ref, t.scrollLeft = 0, n) {
				L(x);
				let e = x ? N.current?.querySelector(`[data-lane-node="${CSS.escape(x)}"]`) : null;
				de.current && e && e.focus({ preventScroll: !0 });
			}
		}
		let n = x ? N.current?.querySelector(`[data-lane-node="${CSS.escape(x)}"]`) : null, r = t.getBoundingClientRect(), i = r.width - 52 - 80, a = (e) => N.current?.querySelector(e)?.getBoundingClientRect() ?? null, o = y ? a(`[data-flow-step="${y.step}"]`) : null, s = y ? a(`[data-lane-node="${CSS.escape(g[y.first]?.id ?? "")}"]`) : null, c = n?.getBoundingClientRect() ?? null, l = o && o.width <= i ? o : s && c && c.right - s.left <= i ? {
			left: s.left,
			right: c.right
		} : c;
		N.current?.style.removeProperty("padding-right");
		let u = t.scrollWidth - t.clientWidth;
		if (l && u > 0) {
			let e = (e) => ({
				l: e.left - r.left + t.scrollLeft,
				r: e.right - r.left + t.scrollLeft
			}), n = [...N.current?.querySelectorAll("[data-lane-node]") ?? []].map((t) => e(t.getBoundingClientRect())).sort((e, t) => e.l - t.l), i = Ht(Vt(t.scrollLeft, u, r, l), Infinity, t.clientWidth, n, e(l));
			i > u && N.current && (N.current.style.paddingRight = `calc(.25rem + ${Math.ceil(i - u)}px)`), t.scrollLeft = i;
		}
		H();
	}, [
		e.ref,
		x,
		y,
		H
	]), n(() => {
		let e = N.current;
		if (!e || typeof ResizeObserver > "u") return;
		let t = new ResizeObserver(() => {
			ae(), H();
		});
		return t.observe(e), V.current && t.observe(V.current), () => t.disconnect();
	}, [ae, H]);
	let fe = t((e = !0) => {
		let t = P.current;
		I(null), P.current = null, e && window.setTimeout(() => t?.focus(), 0);
	}, []);
	n(() => {
		I(null);
	}, [e.ref]), n(() => {
		if (!F) return;
		let e = (e) => {
			e.key === "Escape" && (e.preventDefault(), fe());
		};
		return window.addEventListener("keydown", e), () => window.removeEventListener("keydown", e);
	}, [F, fe]);
	let pe = (e, t) => {
		let n = g.findIndex((e) => e.id === t.id), r = ["ArrowRight", "ArrowDown"].includes(e.key) ? g[(n + 1) % g.length] : ["ArrowLeft", "ArrowUp"].includes(e.key) ? g[(n - 1 + g.length) % g.length] : e.key === "Home" ? g[0] : e.key === "End" ? g.at(-1) : null;
		r && (e.preventDefault(), L(r.id), N.current?.querySelector(`[data-lane-node="${CSS.escape(r.id)}"]`)?.focus());
	}, U = (e) => e.step === "run" ? m.flow.attemptNo(e.attemptNo ?? 1) : m.flow.nodes[e.step] ?? e.step, me = (e) => {
		let t = M(e), { kind: n, title: r, sub: i } = Bn(m, e, A(e), j(e), w.has(e.id)), a = m.flow.lanes[e.lane].label, o = e.step === "run" && (e.role === "collaborator" || [
			"mention",
			"reassign",
			"wakeup",
			"other"
		].includes(e.attempt?.trigger?.kind ?? "")) ? i : null;
		return [
			t ? m.flowGroup.step(t.step) : null,
			a === n ? null : a,
			n,
			r,
			o
		].filter(Boolean).join(" · ");
	}, W = Ut(g, ee, x), G = (e, t) => {
		let n = A(e), r = w.has(e.id);
		return /* @__PURE__ */ p("button", {
			type: "button",
			className: "ms-lnode",
			"data-lane-node": e.id,
			"data-tone": r ? "warn" : Ln[e.state] ?? "idle",
			"data-state": e.state,
			"data-reached": !Qt(e) || r,
			"data-yours": r || void 0,
			"aria-current": e.id === x ? "step" : void 0,
			"aria-pressed": F === e.id,
			"aria-controls": "ms-lanes-detail",
			tabIndex: W === e.id ? 0 : -1,
			"aria-label": `${me(e)} · ${m.flow.states[e.state] ?? e.state}${e.id === x ? ` · ${e.id === S ? m.flow.yourTurn : m.flow.current}` : ""}`,
			style: {
				"--row": String(k.indexOf(e.lane) + 1 + O),
				"--col": String(an(t, v))
			},
			onFocus: () => L(e.id),
			onKeyDown: (t) => pe(t, e),
			onClick: (t) => {
				P.current = t.currentTarget, L(e.id), I(F === e.id ? null : e.id);
			},
			children: [m.flow.lanes[e.lane].label !== m.flow.kinds[e.step] && /* @__PURE__ */ f("span", {
				className: "ms-lnode__lane",
				children: m.flow.lanes[e.lane].label
			}), /* @__PURE__ */ f(Vn, {
				node: e,
				task: n,
				runtime: j(e),
				current: e.id === x,
				yourTurn: r,
				status: r ? null : /* @__PURE__ */ p("span", {
					className: "ms-status ms-lnode__pill",
					"data-tone": Ln[e.state] ?? "idle",
					children: [/* @__PURE__ */ f("span", {
						className: "ms-dot",
						"aria-hidden": "true"
					}), e.state === "stalled" ? m.flow.broken : m.flow.states[e.state] ?? e.state]
				})
			})]
		}, e.id);
	}, he = e.flow ? T(e.flow) : "", ge = B ? M(B) : null;
	return /* @__PURE__ */ p("section", {
		className: "ms-lanes",
		"aria-label": v ? m.flowGroup.laneLabel(he) : m.flow.label(e.title),
		"data-flow": v ? "true" : void 0,
		children: [
			/* @__PURE__ */ f("p", {
				className: "ms-lanes__hint",
				children: v ? m.flowGroup.laneHint : m.flow.hint
			}),
			ne(e) && /* @__PURE__ */ f("p", {
				className: "ms-lanes__offline",
				role: "status",
				children: m.flow.runsHidden
			}),
			h.missing.length > 0 && /* @__PURE__ */ f("p", {
				className: "ms-lanes__hint",
				children: m.flowGroup.laneMissing(h.missing.join(", "))
			}),
			ce > 0 && /* @__PURE__ */ p("button", {
				type: "button",
				className: "ms-lanes__before",
				onClick: () => V.current?.scrollTo({
					left: 0,
					behavior: "smooth"
				}),
				children: ["← ", v && !v[0].current ? m.flowGroup.laneBack(v[0].step) : m.flow.before(ce)]
			}),
			/* @__PURE__ */ f("div", {
				className: "ms-lanes__scroll",
				ref: V,
				onScroll: H,
				"data-more-left": oe.left,
				"data-more-right": oe.right,
				children: /* @__PURE__ */ p("div", {
					className: "ms-lanes__canvas",
					ref: N,
					"data-flow": v ? "true" : void 0,
					style: {
						"--ms-tracks": D,
						"--ms-lane-count": String(k.length)
					},
					onFocus: () => {
						de.current = !0;
					},
					onBlur: (e) => {
						e.currentTarget.contains(e.relatedTarget) || (de.current = !1);
					},
					children: [
						k.map((e, t) => /* @__PURE__ */ p("div", {
							className: "ms-lanes__band",
							"data-lane": e,
							style: { "--row": String(t + 1 + O) },
							"aria-hidden": "true",
							children: [/* @__PURE__ */ f("strong", {
								title: m.flow.lanes[e].hint,
								children: m.flow.lanes[e].label
							}), /* @__PURE__ */ f("i", { className: "ms-lanes__edge" })]
						}, e)),
						/* @__PURE__ */ p("svg", {
							className: "ms-lanes__links",
							width: z.width,
							height: z.height,
							"aria-hidden": "true",
							children: [/* @__PURE__ */ f("defs", { children: [
								"done",
								"active",
								"fail",
								"pending",
								"broken",
								"retry",
								"join"
							].map((e) => /* @__PURE__ */ f("marker", {
								id: `ms-arrow-${e}`,
								className: "ms-lanes__arrow",
								"data-state": e,
								viewBox: "0 0 10 10",
								refX: "10",
								refY: "5",
								markerWidth: "10",
								markerHeight: "10",
								markerUnits: "userSpaceOnUse",
								orient: "auto",
								children: /* @__PURE__ */ f("path", { d: "M 0 1 L 10 5 L 0 9 z" })
							}, e)) }), R.map((e) => /* @__PURE__ */ p("g", {
								"data-state": e.state,
								"data-join": e.join || void 0,
								children: [/* @__PURE__ */ f("path", {
									className: "ms-lanes__link",
									d: e.d,
									markerEnd: `url(#ms-arrow-${e.join && e.state !== "done" ? "join" : e.state})`
								}), e.label && /* @__PURE__ */ f("text", {
									className: "ms-lanes__tag",
									x: e.lx,
									y: e.ly,
									textAnchor: e.anchor ?? "middle",
									children: e.label
								})]
							}, e.key))]
						}),
						v && /* @__PURE__ */ f("span", {
							className: "ms-lanes__corner",
							"aria-hidden": "true"
						}),
						v && /* @__PURE__ */ f("span", {
							className: "ms-lanes__linkrow",
							"aria-hidden": "true"
						}),
						v ? v.map((e) => {
							let t = {
								"--from": String(an(e.first, v)),
								"--to": String(an(e.first + e.count - 1, v) + 1)
							};
							return /* @__PURE__ */ p("div", {
								className: "ms-lanes__group",
								role: "group",
								"aria-labelledby": `ms-flow-step-${e.step}`,
								children: [
									/* @__PURE__ */ f("span", {
										className: "ms-lanes__stepband",
										"data-current": e.current,
										"aria-hidden": "true",
										style: t
									}),
									/* @__PURE__ */ f("span", {
										id: `ms-flow-step-${e.step}`,
										className: "ms-lanes__step",
										"data-flow-step": e.step,
										"data-current": e.current,
										title: e.title,
										style: t,
										children: /* @__PURE__ */ p("span", {
											className: "ms-lanes__stepname",
											children: [
												/* @__PURE__ */ p("strong", { children: [
													/* @__PURE__ */ f("span", { children: m.flowGroup.step(e.step) }),
													"\xA0·\xA0",
													/* @__PURE__ */ f("span", { children: e.title })
												] }),
												/* @__PURE__ */ p("span", {
													className: "ms-status",
													"data-tone": C[e.task.status_code] ?? "idle",
													children: [/* @__PURE__ */ f("span", {
														className: "ms-dot",
														"aria-hidden": "true"
													}), m.statusWords(e.task.status_code).label]
												}),
												e.current && /* @__PURE__ */ f("span", {
													className: "ms-badge",
													children: m.flowGroup.current
												})
											]
										})
									}),
									g.slice(e.first, e.first + e.count).map((t, n) => G(t, e.first + n))
								]
							}, e.ref);
						}) : g.map((e, t) => G(e, t))
					]
				})
			}),
			/* @__PURE__ */ f("section", {
				id: "ms-lanes-detail",
				className: "ms-lanes__detail",
				"data-open": !!B,
				"aria-live": "polite",
				"aria-labelledby": B ? "ms-lanes-detail-title" : void 0,
				children: B ? /* @__PURE__ */ p(d, { children: [/* @__PURE__ */ p("header", { children: [/* @__PURE__ */ p("div", { children: [/* @__PURE__ */ p("span", {
					className: "ms-lnode__kind",
					children: [
						ge ? `${m.flowGroup.laneStep(ge.step, ge.title)} · ` : "",
						m.flow.lanes[B.lane].label,
						" · ",
						U(B)
					]
				}), /* @__PURE__ */ f("h4", {
					id: "ms-lanes-detail-title",
					children: m.flow.states[B.state] ?? B.state
				})] }), /* @__PURE__ */ f("button", {
					type: "button",
					className: "ms-icon-button",
					onClick: () => fe(),
					"aria-label": m.flow.close,
					children: "×"
				})] }), /* @__PURE__ */ f(Kn, {
					node: B,
					task: A(B),
					runtime: j(B)
				})] }) : /* @__PURE__ */ f("p", {
					className: "ms-muted",
					children: m.flow.detailEmpty
				})
			}),
			/* @__PURE__ */ f("ol", {
				className: "ms-sr",
				"aria-label": m.flow.edgesLabel,
				children: _.map((e) => {
					let t = g.find((t) => t.id === e.from), n = g.find((t) => t.id === e.to);
					if (!t || !n) return null;
					let r = m.flow.edgeStates[e.state] ?? e.state, i = M(t), a = M(n);
					return /* @__PURE__ */ f("li", { children: e.join && i && a ? m.flowGroup.laneJoin(i.step, a.step, r) : m.flow.edge(me(t), me(n), r) }, `${e.from}>${e.to}`);
				})
			})
		]
	});
}
// src/Flow.tsx
function Xn({ taskId: e }) {
	let t = q(), n = Hn(e), r = n === void 0 ? t.feedback.excerptLoading : n === null ? t.feedback.lineUnavailable : `“${ht(n.text)}”`;
	return /* @__PURE__ */ f("span", {
		className: "ms-badge ms-flowsteps__feedback",
		title: t.feedback.markTitle(r),
		children: t.feedback.mark
	});
}
function Zn({ task: e, mark: t }) {
	let n = q(), r = e.flow;
	return !r || !r.step ? null : /* @__PURE__ */ f("span", {
		className: "ms-flowchip",
		"data-flow": t ?? 0,
		"data-tone": r.needs_user ? "warn" : void 0,
		title: n.flowGroup.chipTitle(T(r), r.step, r.total_known),
		children: n.flowGroup.chip(r.step)
	});
}
function Qn({ task: e, mark: t, onOpen: n, flowTasks: r }) {
	let i = q(), a = e.flow;
	if (!a) return null;
	let o = T(a), s = a.steps.find((e) => e.ref === a.parent_ref);
	return /* @__PURE__ */ p("section", {
		className: "ms-flowsteps",
		"data-flow": t ?? 0,
		"aria-labelledby": `ms-flow-${e.ref}`,
		children: [
			/* @__PURE__ */ p("header", {
				className: "ms-flowsteps__head",
				children: [
					/* @__PURE__ */ f("h3", {
						id: `ms-flow-${e.ref}`,
						children: i.flowGroup.named(o)
					}),
					a.needs_user && /* @__PURE__ */ f("span", {
						className: "ms-badge",
						"data-tone": "warn",
						children: i.flowGroup.needsYou
					}),
					s && /* @__PURE__ */ f("span", {
						className: "ms-muted",
						children: i.flowGroup.continues(s.step)
					})
				]
			}),
			/* @__PURE__ */ f("ol", {
				className: "ms-flowsteps__list",
				"aria-label": i.flowGroup.stepsLabel(o),
				children: a.steps.map((t) => {
					let a = t.ref === e.ref, o = t.status_code ? C[t.status_code] ?? "idle" : "off", s = t.status_code ? i.statusWords(t.status_code).label : i.flowGroup.offDesk, c = a ? e : r?.find((e) => e.ref === t.ref), l = c ? y(c) : null, u = /* @__PURE__ */ p(d, { children: [
						/* @__PURE__ */ f("span", {
							className: "ms-flowsteps__n",
							children: i.flowGroup.step(t.step)
						}),
						/* @__PURE__ */ f("span", {
							className: "ms-flowsteps__title",
							children: t.title
						}),
						/* @__PURE__ */ p("span", {
							className: "ms-status",
							"data-tone": o,
							children: [/* @__PURE__ */ f("span", {
								className: "ms-dot",
								"aria-hidden": "true"
							}), s]
						}),
						a && /* @__PURE__ */ f("span", {
							className: "ms-badge",
							children: i.flowGroup.current
						}),
						l && /* @__PURE__ */ f(Xn, { taskId: l })
					] });
					return /* @__PURE__ */ f("li", {
						"data-current": a,
						"data-needs": t.needs_user,
						children: a || !t.status_code ? /* @__PURE__ */ f("span", {
							className: "ms-flowsteps__step",
							"aria-current": a ? "step" : void 0,
							children: u
						}) : /* @__PURE__ */ f("button", {
							type: "button",
							className: "ms-flowsteps__step",
							"aria-label": `${i.flowGroup.open(t.step, t.title)} (${s}${l ? ` · ${i.feedback.mark}` : ""})`,
							onClick: (e) => n(t.ref, e.currentTarget),
							children: u
						})
					}, t.ref);
				})
			}),
			/* @__PURE__ */ f("p", {
				className: "ms-muted ms-flowsteps__note",
				children: i.flowGroup.knownSoFar(a.total_known)
			})
		]
	});
}
// src/Detail.tsx
function Z({ value: e, label: t }) {
	let r = q(), [i, a] = o(!1);
	return n(() => {
		if (!i) return;
		let e = window.setTimeout(() => a(!1), 1600);
		return () => window.clearTimeout(e);
	}, [i]), /* @__PURE__ */ p("button", {
		type: "button",
		className: "ms-chip-button",
		"data-done": i,
		onClick: () => {
			navigator.clipboard?.writeText(e).then(() => a(!0));
		},
		"aria-label": `${t ?? r.result.copy}: ${e}`,
		children: [
			/* @__PURE__ */ f("span", {
				"aria-hidden": "true",
				children: i ? "✓" : "⧉"
			}),
			i ? r.result.copied : t ?? r.result.copy,
			/* @__PURE__ */ f("span", {
				className: "ms-sr",
				"aria-live": "polite",
				children: i ? `${r.result.copied} ${e}` : ""
			})
		]
	});
}
function $n({ task: e }) {
	let t = q(), n = t.statusWords(e.status_code), r = e.status_code === "queued" && (e.elapsed_s ?? 0) > 600, i = e.status_code === "needs_confirm" ? ar(t, e.status_detail?.reason_code) : null, a = e.status_code === "failed" || e.status_code === "stalled" ? e.failure_code : null, o = a ? t.failureText(a).why : null, s = tr(e);
	return /* @__PURE__ */ p("section", {
		className: "ms-state",
		"data-tone": C[e.status_code] ?? "idle",
		"aria-label": n.label,
		children: [
			/* @__PURE__ */ p("span", {
				className: "ms-status",
				"data-tone": C[e.status_code] ?? "idle",
				children: [/* @__PURE__ */ f("span", {
					className: "ms-dot",
					"aria-hidden": "true"
				}), or(t, e)]
			}),
			N(e) && /* @__PURE__ */ f("span", {
				className: "ms-badge",
				children: t.dismissedTag
			}),
			/* @__PURE__ */ p("dl", { children: [/* @__PURE__ */ p("div", { children: [/* @__PURE__ */ f("dt", { children: t.meaningLabel }), /* @__PURE__ */ f("dd", { children: e.status_code === "retrying" && e.max_attempts ? t.retryingMeaning(e.max_attempts) : s ? t.assignRetrying(t.launchErrors.assignRetrying(t.friendly(s))) : i ?? o ?? ir(t, e) ?? rr(t, e) ?? n.meaning })] }), /* @__PURE__ */ p("div", { children: [/* @__PURE__ */ f("dt", { children: t.nextLabel }), /* @__PURE__ */ f("dd", { children: r ? t.queuedLong(t.duration((e.elapsed_s ?? 0) * 1e3)) : nr(t, e) })] })] }),
			/* @__PURE__ */ f(er, {
				task: e,
				taskId: y(e)
			})
		]
	});
}
function er({ task: e, taskId: t }) {
	let n = q(), r = Hn(t);
	return t ? r ? /* @__PURE__ */ p("details", {
		className: "ms-state__feedback",
		"data-state": "ready",
		children: [/* @__PURE__ */ p("summary", { children: [
			n.feedback.lineLabel,
			"“",
			ht(r.text),
			"”"
		] }), /* @__PURE__ */ f(Gn, {
			task: e,
			taskId: t
		})]
	}) : /* @__PURE__ */ p("p", {
		className: "ms-state__feedback",
		"data-state": r === void 0 ? "loading" : "unavailable",
		role: r === void 0 ? "status" : void 0,
		children: [n.feedback.lineLabel, r === void 0 ? n.feedback.lineLoading : /* @__PURE__ */ p(d, { children: [n.feedback.lineUnavailable, /* @__PURE__ */ f(Un, { task: e })] })]
	}) : null;
}
var tr = (e) => e.status_code === "handing_off" && e.status_detail?.reason_code?.startsWith("assign_") ? e.status_detail.reason_code.slice(7) : null;
function nr(e, t) {
	return N(t) ? e.dismissedNext : tr(t) ? e.assignRetryingNext : t.status_detail?.reason_code === "collaborating" ? e.collab.next(t.agent.name || e.collab.someone, t.status_detail.collaborator?.name || e.collab.someone) : e.statusWords(t.status_code).next;
}
function rr(e, t) {
	return t.status_detail?.reason_code === "collaborating" ? e.collab.meaning(t.agent.name || e.collab.someone, t.status_detail.collaborator?.name || e.collab.someone) : null;
}
function ir(e, t) {
	if (t.status_code !== "resumed") return null;
	let n = t.bot_pickup, r = M(t), i = r?.via === "bot" ? r.name : n?.bot_slug ?? "";
	return n ? n.state === "done" ? e.resumedMeaning.botDone(i) : e.resumedMeaning.botPending(i) : (t.resumptions.filter((e) => e.confirmed && !e.superseded).at(-1)?.local_ref ?? "").startsWith("manual:") ? e.resumedMeaning.page : e.resumedMeaning.bot;
}
function ar(e, t) {
	return t && Object.prototype.hasOwnProperty.call(e.confirmMeaning, t) ? e.confirmMeaning[t] : null;
}
function or(e, t) {
	let n = t.feedback?.current_round;
	if (n && (t.status_code === "running" || t.status_code === "queued")) return e.feedback.roundRunning(n);
	if (n && t.status_code === "needs_confirm") return e.feedback.roundConfirm(n);
	let r = e.statusWords(t.status_code).label;
	return t.attempt && (t.status_code === "running" || t.status_code === "retrying" || t.status_code === "stalled") ? `${r} · ${e.attempt(t.attempt, t.max_attempts)}` : r;
}
var sr = 320, cr = 65536;
async function lr(e, t) {
	let n = e.raw ? await e.raw(t) : await fetch(t, { credentials: "same-origin" });
	if (!n.ok) throw Error(`http_${n.status}`);
	return n.arrayBuffer();
}
function ur({ file: e }) {
	let t = q(), r = l(), i = se(e), a = i ? le(e.name) : null, [s, c] = o(null), [u, m] = o(!1), [h, g] = o(!1);
	n(() => () => {
		s?.url && URL.revokeObjectURL(s.url);
	}, [s]);
	let _ = H(e.size), v = e.status === "downloaded" || e.status === "rejected" || e.status === "pending" ? e.status : "rejected", y = v === "downloaded" ? "ok" : v === "pending" ? "run" : "fail", b = async () => {
		if (i) {
			m(!0), g(!1);
			try {
				let t = URL.createObjectURL(new Blob([await lr(r, i)], { type: "application/octet-stream" })), n = document.createElement("a");
				n.href = t, n.download = e.name.replace(/[\u0000-\u001f\u007f/\\]/g, "_") || "file", document.body.appendChild(n), n.click(), n.remove(), window.setTimeout(() => URL.revokeObjectURL(t), 3e4);
			} catch {
				g(!0);
			} finally {
				m(!1);
			}
		}
	}, x = async () => {
		if (s) c(null);
		else if (i && a) {
			m(!0), g(!1);
			try {
				let e = await lr(r, i);
				a.kind === "image" ? c({ url: URL.createObjectURL(new Blob([e], { type: a.mime })) }) : c({
					text: new TextDecoder().decode(e.slice(0, cr)),
					cut: e.byteLength > cr
				});
			} catch {
				g(!0);
			} finally {
				m(!1);
			}
		}
	};
	return /* @__PURE__ */ p("li", {
		className: "ms-file",
		"data-state": v,
		children: [
			/* @__PURE__ */ p("div", {
				className: "ms-file__head",
				children: [/* @__PURE__ */ f("strong", {
					className: "ms-file__name",
					children: e.name
				}), /* @__PURE__ */ p("span", {
					className: "ms-status",
					"data-tone": y,
					children: [/* @__PURE__ */ f("span", {
						className: "ms-dot",
						"aria-hidden": "true"
					}), t.result.fileStates[v]]
				})]
			}),
			/* @__PURE__ */ p("div", {
				className: "ms-file__meta",
				children: [_ && /* @__PURE__ */ f("span", { children: _ }), e.sha256 && /* @__PURE__ */ p("span", {
					className: "ms-id",
					children: [
						t.result.sha,
						" ",
						/* @__PURE__ */ f("code", {
							title: e.sha256,
							children: e.sha256.slice(0, 12)
						}),
						/* @__PURE__ */ f(Z, { value: e.sha256 })
					]
				})]
			}),
			v === "rejected" && /* @__PURE__ */ f("p", {
				className: "ms-file__why",
				children: t.fileReason(e.reason_code)
			}),
			v === "pending" && /* @__PURE__ */ f("p", {
				className: "ms-file__why ms-muted",
				children: t.result.pendingHint
			}),
			i && /* @__PURE__ */ p("div", {
				className: "ms-actions",
				children: [/* @__PURE__ */ f("button", {
					type: "button",
					className: "ms-button ms-button--small",
					disabled: u,
					"aria-label": t.result.downloadName(e.name),
					onClick: () => void b(),
					children: t.result.download
				}), a && /* @__PURE__ */ f("button", {
					type: "button",
					className: "ms-button ms-button--small",
					disabled: u,
					"aria-expanded": !!s,
					onClick: () => void x(),
					children: s ? t.result.hidePreview : t.result.preview
				})]
			}),
			h && /* @__PURE__ */ f("p", {
				className: "ms-file__why",
				role: "alert",
				children: t.result.fileFailed
			}),
			s?.url && /* @__PURE__ */ f("img", {
				className: "ms-file__image",
				src: s.url,
				alt: e.name
			}),
			s?.text !== void 0 && /* @__PURE__ */ p(d, { children: [/* @__PURE__ */ f("pre", {
				className: "ms-file__text",
				children: s.text
			}), s.cut && /* @__PURE__ */ f("p", {
				className: "ms-muted",
				children: t.result.previewCut
			})] })
		]
	});
}
function dr({ files: e }) {
	let t = q();
	return /* @__PURE__ */ p(d, { children: [/* @__PURE__ */ f("p", {
		className: "ms-result__label",
		children: t.result.filesTitle
	}), /* @__PURE__ */ f("ul", {
		className: "ms-files",
		children: e.map((e, t) => /* @__PURE__ */ f(ur, { file: e }, `${e.attachment_id ?? ""}:${e.name}:${t}`))
	})] });
}
function fr({ task: e }) {
	let t = q(), n = e.multica.identifier || t.flow.nodes.issue, r = R(e.multica.issue_url);
	return /* @__PURE__ */ p("p", {
		className: "ms-muted",
		children: [t.result.seeInMultica(n), r && /* @__PURE__ */ p(d, { children: [" ", /* @__PURE__ */ p("a", {
			className: "ms-link",
			href: r,
			target: "_blank",
			rel: "noopener noreferrer",
			children: [t.result.openInMultica(n), " ↗"]
		})] })]
	});
}
function pr({ task: e }) {
	let t = q(), [n, r] = o(!1), i = e.result, a = (i.summary || "").trim(), s = a.length > sr || a.split("\n").length > 5, c = i.failure && (e.status_code === "failed" || e.status_code === "stalled" || e.status_code === "retrying") ? i.failure : null, l = c ? t.failureText(e.failure_code ?? c.reason_code) : null, u = i.raw_ref, m = e.status_detail;
	return /* @__PURE__ */ p("section", {
		className: "ms-result",
		"aria-labelledby": `ms-result-${e.ref}`,
		children: [
			/* @__PURE__ */ f("h3", {
				id: `ms-result-${e.ref}`,
				className: "ms-result__title",
				children: t.result.title
			}),
			a ? /* @__PURE__ */ p(d, { children: [
				i.summary_source && /* @__PURE__ */ f("p", {
					className: "ms-result__label",
					children: t.result.source[i.summary_source] ?? i.summary_source
				}),
				/* @__PURE__ */ f("div", {
					className: "ms-result__text",
					"data-open": n || !s,
					children: a
				}),
				s && /* @__PURE__ */ f("button", {
					type: "button",
					className: "ms-link",
					"aria-expanded": n,
					onClick: () => r(!n),
					children: n ? t.result.collapse : t.result.expand
				}),
				i.truncated && /* @__PURE__ */ f("p", {
					className: "ms-muted",
					children: t.result.truncated
				})
			] }) : /* @__PURE__ */ f("p", {
				className: "ms-muted",
				children: t.result.empty[i.reason ?? ""] ?? t.result.empty.not_finished
			}),
			!a && i.reason === "no_text" && /* @__PURE__ */ f(fr, { task: e }),
			i.artifacts.length > 0 && /* @__PURE__ */ p(d, { children: [/* @__PURE__ */ f("p", {
				className: "ms-result__label",
				children: t.result.artifacts
			}), /* @__PURE__ */ f("ul", {
				className: "ms-artifacts",
				children: i.artifacts.map((n, r) => {
					let i = n.kind === "pr" || n.kind === "link" ? R(n.value) : null, a = n.label || (n.kind === "commit" ? n.value.slice(0, 12) : n.value);
					return /* @__PURE__ */ p("li", { children: [
						/* @__PURE__ */ f("span", {
							className: "ms-artifacts__kind",
							children: t.result.kinds[n.kind] ?? n.kind
						}),
						/* @__PURE__ */ f("code", {
							title: n.value,
							children: a
						}),
						n.checked === !1 && n.kind === "commit" && e.status_code === "needs_confirm" && /* @__PURE__ */ f("span", {
							className: "ms-badge",
							"data-tone": "warn",
							children: t.result.unchecked
						}),
						/* @__PURE__ */ f(Z, { value: n.value }),
						i && /* @__PURE__ */ f("a", {
							className: "ms-link",
							href: i,
							target: "_blank",
							rel: "noopener noreferrer",
							children: t.result.openLink
						})
					] }, `${n.kind}-${r}`);
				})
			})] }),
			Array.isArray(i.files) && i.files.length > 0 && /* @__PURE__ */ f(dr, { files: i.files }),
			l && /* @__PURE__ */ p("div", {
				className: `ms-callout ${e.status_code === "failed" ? "ms-callout--fail" : "ms-callout--warn"} ms-result__failure`,
				children: [
					/* @__PURE__ */ p("p", { children: [/* @__PURE__ */ f("strong", { children: e.status_code === "retrying" ? t.result.lastAttempt : e.status_code === "stalled" ? t.result.stalledTitle : t.result.failureTitle }), l.why] }),
					e.status_code !== "retrying" && /* @__PURE__ */ p("p", { children: [/* @__PURE__ */ f("strong", { children: t.result.suggestion }), l.action] }),
					c?.raw && /* @__PURE__ */ f("p", {
						className: "ms-result__raw",
						children: /* @__PURE__ */ f("code", { children: c.raw })
					})
				]
			}),
			/* @__PURE__ */ p("details", {
				className: "ms-raw",
				children: [
					/* @__PURE__ */ f("summary", { children: t.result.raw }),
					/* @__PURE__ */ p("dl", {
						className: "ms-facts",
						children: [
							u.issue_identifier && /* @__PURE__ */ p("div", {
								className: "ms-fact",
								children: [/* @__PURE__ */ f("dt", { children: t.result.rawFields.issue }), /* @__PURE__ */ p("dd", { children: [/* @__PURE__ */ f("code", { children: u.issue_identifier }), /* @__PURE__ */ f(Z, { value: u.issue_identifier })] })]
							}),
							u.task_id && /* @__PURE__ */ p("div", {
								className: "ms-fact",
								children: [/* @__PURE__ */ f("dt", { children: t.result.rawFields.task }), /* @__PURE__ */ p("dd", { children: [/* @__PURE__ */ f("code", { children: u.task_id }), /* @__PURE__ */ f(Z, { value: u.task_id })] })]
							}),
							u.comment_id && /* @__PURE__ */ p("div", {
								className: "ms-fact",
								children: [/* @__PURE__ */ f("dt", { children: t.result.rawFields.comment }), /* @__PURE__ */ f("dd", { children: /* @__PURE__ */ f("code", { children: u.comment_id }) })]
							}),
							u.channel && /* @__PURE__ */ p("div", {
								className: "ms-fact",
								children: [/* @__PURE__ */ f("dt", { children: t.result.rawFields.channel }), /* @__PURE__ */ f("dd", { children: t.result.source[u.channel === "output_last_line" ? "output" : u.channel] ?? u.channel })]
							}),
							[
								"task_status",
								"failure_reason",
								"runtime_status"
							].map((e) => m[e] ? /* @__PURE__ */ p("div", {
								className: "ms-fact",
								children: [/* @__PURE__ */ f("dt", { children: t.result.rawFields[e] }), /* @__PURE__ */ f("dd", { children: /* @__PURE__ */ f("code", { children: String(m[e]) }) })]
							}, e) : null)
						]
					}),
					!!e.attempts?.length && /* @__PURE__ */ p("section", {
						className: "ms-attempts",
						"aria-label": t.result.attemptsTitle,
						children: [
							/* @__PURE__ */ f("p", {
								className: "ms-result__label",
								children: t.result.attemptsTitle
							}),
							/* @__PURE__ */ f("ol", { children: e.attempts.map((n) => /* @__PURE__ */ p("li", { children: [
								/* @__PURE__ */ p("p", { children: [
									/* @__PURE__ */ f("strong", { children: t.result.attemptLine(n.attempt, n.status) }),
									n.superseded_by && /* @__PURE__ */ f("span", {
										className: "ms-badge",
										children: t.result.superseded
									}),
									v(e, n.task_id) && /* @__PURE__ */ f("span", {
										className: "ms-badge",
										children: t.feedback.retired
									}),
									/* @__PURE__ */ p("small", { children: [
										" ",
										t.dateTime(n.started_at),
										n.completed_at ? ` → ${t.dateTime(n.completed_at)}` : "",
										n.runtime_status ? ` · ${t.result.rawFields.runtime_status} ${n.runtime_status}` : ""
									] })
								] }),
								n.failure_reason && /* @__PURE__ */ p("p", {
									className: "ms-attempts__why",
									children: [
										t.failureText(n.failure_reason).why,
										" ",
										/* @__PURE__ */ f("code", { children: n.failure_reason })
									]
								}),
								n.messages.length ? /* @__PURE__ */ f("ul", {
									className: "ms-attempts__messages",
									children: n.messages.map((e) => /* @__PURE__ */ p("li", { children: [
										/* @__PURE__ */ p("code", { children: [
											"#",
											e.seq,
											" ",
											e.type
										] }),
										" ",
										e.summary
									] }, e.seq))
								}) : /* @__PURE__ */ f("p", {
									className: "ms-muted",
									children: t.result.noMessages
								})
							] }, n.task_id)) }),
							/* @__PURE__ */ f("p", {
								className: "ms-muted",
								children: t.result.messagesNote
							})
						]
					}),
					/* @__PURE__ */ f("p", {
						className: "ms-muted",
						children: t.result.rawHint
					})
				]
			})
		]
	});
}
function mr({ task: e }) {
	let t = q(), n = $e(e.attached_files);
	return n.length ? /* @__PURE__ */ p("section", {
		className: "ms-result ms-sent",
		"aria-labelledby": `ms-sent-${e.ref}`,
		children: [
			/* @__PURE__ */ f("h3", {
				id: `ms-sent-${e.ref}`,
				className: "ms-result__title",
				children: t.attachments.sentTitle
			}),
			n.map(({ via: e, files: n }) => /* @__PURE__ */ p("div", { children: [/* @__PURE__ */ f("p", {
				className: "ms-result__label",
				children: t.attachments.sentVia[e]
			}), /* @__PURE__ */ f("ul", {
				className: "ms-files",
				children: n.map((e, t) => /* @__PURE__ */ p("li", {
					className: "ms-file",
					"data-state": "sent",
					children: [/* @__PURE__ */ f("div", {
						className: "ms-file__head",
						children: /* @__PURE__ */ f("strong", {
							className: "ms-file__name",
							children: e.name
						})
					}), typeof e.size == "number" && /* @__PURE__ */ f("div", {
						className: "ms-file__meta",
						children: /* @__PURE__ */ f("span", { children: et(e.size) })
					})]
				}, `${e.attachment_id ?? ""}:${e.name}:${t}`))
			})] }, e)),
			/* @__PURE__ */ f("p", {
				className: "ms-muted",
				children: t.attachments.noDelete
			})
		]
	}) : null;
}
function hr({ task: e, agentLine: t, chatUrl: n, runtime: r, runtimes: i, busy: a, launchBlocked: o, onAction: s, flowMark: c, onOpenStep: l, flowTasks: u, runtimeFor: m, webUrlHint: h, onFixWebUrl: g }) {
	let _ = q(), v = e.buttons, y = e.status_code === "needs_confirm" ? F(e) : {
		rejected: 0,
		pending: 0
	}, b = I(e), x = R(e.multica.issue_url), S = M(e), C = A(e);
	return /* @__PURE__ */ p(d, { children: [
		/* @__PURE__ */ p("p", {
			className: "ms-detail__meta",
			children: [
				/* @__PURE__ */ f("span", {
					className: "ms-avatar",
					"aria-hidden": "true",
					children: (t || "?").charAt(0).toUpperCase()
				}),
				/* @__PURE__ */ f("span", { children: t }),
				b && /* @__PURE__ */ p(d, { children: [/* @__PURE__ */ f("span", {
					"aria-hidden": "true",
					children: "·"
				}), /* @__PURE__ */ f("span", { children: b })] }),
				e.elapsed_s != null && /* @__PURE__ */ p(d, { children: [/* @__PURE__ */ f("span", {
					"aria-hidden": "true",
					children: "·"
				}), /* @__PURE__ */ f("span", { children: _.duration(e.elapsed_s * 1e3) })] }),
				S && /* @__PURE__ */ p(d, { children: [/* @__PURE__ */ f("span", {
					"aria-hidden": "true",
					children: "·"
				}), /* @__PURE__ */ f("span", {
					className: "ms-detail__origin",
					"data-via": S.via,
					children: S.via === "bot" ? _.launchedBot(S.name) : _.launchedApp
				})] }),
				R(n) && /* @__PURE__ */ f("a", {
					className: "ms-link",
					href: R(n),
					target: "_blank",
					rel: "noopener noreferrer",
					children: _.chat.inMultica
				})
			]
		}),
		e.flow && l && /* @__PURE__ */ f(Qn, {
			task: e,
			mark: c,
			onOpen: l,
			flowTasks: u
		}),
		/* @__PURE__ */ f($n, { task: e }),
		/* @__PURE__ */ f(pr, { task: e }),
		/* @__PURE__ */ f(mr, { task: e }),
		/* @__PURE__ */ f(Yn, {
			task: e,
			runtime: r ?? null,
			runtimes: i,
			flowTasks: u,
			runtimeFor: m
		}),
		/* @__PURE__ */ p("div", {
			className: "ms-detail__actions",
			role: "group",
			"aria-label": _.nextLabel,
			children: [
				v.map(({ action: t, primary: n }) => /* @__PURE__ */ f("button", {
					type: "button",
					className: `ms-button${n ? " ms-button--primary" : ""}`,
					disabled: a || o && t === "launch_again" || !!L(e, t),
					"aria-describedby": o && t === "launch_again" ? `ms-launch-blocked-${e.ref}` : L(e, t) ? `ms-rerun-blocked-${e.ref}` : void 0,
					onClick: () => s(t),
					children: _.actionLabel(t)
				}, t)),
				o && v.some((e) => e.action === "launch_again") && /* @__PURE__ */ f("span", {
					id: `ms-launch-blocked-${e.ref}`,
					className: "ms-muted ms-detail__hint",
					children: _.launchBlocked
				}),
				v.some((t) => L(e, t.action)) && /* @__PURE__ */ f("span", {
					id: `ms-rerun-blocked-${e.ref}`,
					className: "ms-muted ms-detail__hint",
					children: _.rerunBlocked
				}),
				x ? /* @__PURE__ */ f("a", {
					className: "ms-button",
					href: x,
					target: "_blank",
					rel: "noopener noreferrer",
					children: _.actions.open_multica
				}) : e.multica.identifier && /* @__PURE__ */ f(Z, {
					value: e.multica.identifier,
					label: _.result.copyId(e.multica.identifier)
				}),
				x && /* @__PURE__ */ f(Fn, {
					show: h,
					onFix: g
				}),
				y.rejected > 0 && /* @__PURE__ */ f("span", {
					className: "ms-detail__hint",
					"data-tone": "warn",
					children: _.result.rejectedHint(y.rejected)
				}),
				y.pending > 0 && /* @__PURE__ */ f("span", {
					className: "ms-detail__hint",
					"data-tone": "warn",
					children: _.result.pendingConfirmHint(y.pending)
				}),
				C && e.status_code === "needs_confirm" && /* @__PURE__ */ f("span", {
					className: "ms-muted ms-detail__hint",
					children: _.needs.commitToCheck(C.slice(0, 7))
				})
			]
		})
	] });
}
// src/AiSetup.tsx
var gr = c, _r = typeof gr.useChatLauncher == "function" ? gr.useChatLauncher : () => null;
function vr({ board: e, flows: t }) {
	let n = q(), r = _r(), [i, a] = o(null), [s, c] = o(!1), l = he(r) ? (e.crew_agents ?? []).flatMap((e) => {
		let t = ge(e);
		return t ? [{
			name: e.name,
			slot: t
		}] : [];
	}) : [], [u, d] = o(null), m = l.find((e) => e.slot === u) ?? l[0], h = t.length > 1, g = (e, t) => {
		let i = n.aiSetup.message(n.dw.flows[e].title, e);
		if (!r || !he(r)) a(i);
		else try {
			let e = r.openChat(Je(i, t));
			e && typeof e.catch == "function" && e.catch(() => a(i));
		} catch {
			a(i);
		}
	};
	return /* @__PURE__ */ p("div", {
		className: "ms-aisetup",
		children: [
			/* @__PURE__ */ f("p", {
				className: "ms-muted",
				children: n.aiSetup.hint
			}),
			/* @__PURE__ */ p("div", {
				className: "ms-actions",
				children: [t.map((e) => /* @__PURE__ */ f("button", {
					type: "button",
					className: "ms-button",
					onClick: () => g(e),
					children: h ? n.aiSetup.buttonFor(n.dw.flows[e].short) : n.aiSetup.button
				}, e)), l.length > 0 && /* @__PURE__ */ f("button", {
					type: "button",
					className: "ms-button",
					"aria-expanded": s,
					onClick: () => c(!s),
					children: n.aiSetup.toBot
				})]
			}),
			s && m && /* @__PURE__ */ p("div", {
				className: "ms-actions",
				children: [/* @__PURE__ */ p("label", { children: [n.aiSetup.botLabel, /* @__PURE__ */ f("select", {
					value: m.slot,
					onChange: (e) => d(e.target.value),
					children: l.map((e) => /* @__PURE__ */ f("option", {
						value: e.slot,
						children: e.name
					}, e.slot))
				})] }), t.map((e) => /* @__PURE__ */ f("button", {
					type: "button",
					className: "ms-button",
					onClick: () => g(e, m.slot),
					children: n.aiSetup.openInBot(h ? n.dw.flows[e].short : void 0)
				}, e))]
			}),
			i && /* @__PURE__ */ p("div", {
				className: "ms-callout",
				role: "status",
				children: [
					/* @__PURE__ */ f("p", { children: n.aiSetup.copyIntro }),
					/* @__PURE__ */ f("pre", {
						className: "ms-file__text",
						children: i
					}),
					/* @__PURE__ */ f(Z, { value: i })
				]
			})
		]
	});
}
// src/Agents.tsx
function yr({ agent: e, launcher: t, onFallback: n }) {
	let r = q(), i = ge(e);
	if (!i) return null;
	let a = async () => {
		try {
			await t.openChat({ slotKey: i });
		} catch {
			n(r.chat.unavailable(e.name));
		}
	};
	return /* @__PURE__ */ f("button", {
		type: "button",
		className: "ms-button ms-button--small",
		onClick: () => void a(),
		children: r.chat.open
	});
}
function br({ agent: e, board: t, canLaunch: n, onLaunch: r, onOpenTask: i }) {
	let a = q(), o = t.tasks.find((t) => t.ref === e.recent_task_ref), s = R(e.chat_url), c = wn(e), l = e.name || e.id.slice(0, 8), u = Dn(a, e);
	return /* @__PURE__ */ p("li", {
		className: "ms-agent",
		"data-online": c,
		children: [
			/* @__PURE__ */ f("span", {
				className: "ms-avatar",
				"aria-hidden": "true",
				children: Ge(e.name)
			}),
			/* @__PURE__ */ p("span", {
				className: "ms-agent__body",
				children: [
					/* @__PURE__ */ f("strong", { children: l }),
					/* @__PURE__ */ p("small", {
						className: "ms-agent__rt",
						children: [e.runtime && /* @__PURE__ */ p(d, { children: [a.agents.runsOnLabel, " "] }), /* @__PURE__ */ f(En, { runtime: e.runtime })]
					}),
					u && /* @__PURE__ */ f("small", {
						className: "ms-agent__why",
						children: u
					}),
					o && /* @__PURE__ */ f("button", {
						type: "button",
						className: "ms-link ms-agent__recent",
						onClick: (e) => i(o.ref, e.currentTarget),
						children: a.agents.recentTask(o.title)
					})
				]
			}),
			/* @__PURE__ */ p("span", {
				className: "ms-agent__end",
				children: [/* @__PURE__ */ p("span", {
					className: "ms-status",
					"data-tone": c ? "ok" : "off",
					children: [/* @__PURE__ */ f("span", {
						className: "ms-dot",
						"aria-hidden": "true"
					}), c ? a.agents.online : e.runtime?.status === "offline" ? a.agents.offline : a.agents.statusUnknown]
				}), /* @__PURE__ */ p("span", {
					className: "ms-agent__actions",
					children: [n && /* @__PURE__ */ f("button", {
						type: "button",
						className: `ms-button ms-button--small${c ? " ms-button--primary" : ""}`,
						"aria-label": a.agents.handToLabel(l),
						onClick: (t) => r(e.id, t.currentTarget),
						children: a.agents.handTo
					}), s && /* @__PURE__ */ f("a", {
						className: "ms-link",
						href: s,
						target: "_blank",
						rel: "noopener noreferrer",
						children: a.chat.inMultica
					})]
				})]
			})
		]
	});
}
var xr = (e) => [...e].sort((e, t) => Number(t.status === "online") - Number(e.status === "online"));
function Sr({ board: e, busy: t, onOpenTask: n, onNew: r, onPrepare: i, onSync: a, onConnect: s, onNote: c, onLaunch: l }) {
	let u = q(), m = _r(), [h, g] = o(!1), _ = {
		mine: u.agents.mine,
		shared: u.agents.shared,
		unsorted: u.agents.unsorted
	}, v = R(e.links.multica_agents), y = e.connection.status === "connected", b = e.runtimes.some((e) => e.kind === "unknown"), x = (t) => /* @__PURE__ */ f(br, {
		agent: t,
		board: e,
		canLaunch: y,
		onLaunch: l,
		onOpenTask: n
	}, t.id);
	if (Nn(e)) return /* @__PURE__ */ p("div", {
		className: "ms-agents-view",
		children: [/* @__PURE__ */ f("header", {
			className: "ms-section-head",
			children: /* @__PURE__ */ p("div", { children: [/* @__PURE__ */ f("h2", {
				id: "ms-agents-title",
				tabIndex: -1,
				children: u.agents.title
			}), /* @__PURE__ */ f("p", {
				className: "ms-muted",
				children: u.agents.intro
			})] })
		}), /* @__PURE__ */ f(Mn, { onConnect: s })]
	});
	let S = fe(e), C = S.next === "launch";
	return /* @__PURE__ */ p("div", {
		className: "ms-agents-view",
		children: [
			/* @__PURE__ */ p("header", {
				className: "ms-section-head",
				children: [
					/* @__PURE__ */ p("div", { children: [/* @__PURE__ */ f("h2", {
						id: "ms-agents-title",
						tabIndex: -1,
						children: u.agents.title
					}), /* @__PURE__ */ f("p", {
						className: "ms-muted",
						children: u.agents.intro
					})] }),
					/* @__PURE__ */ p("div", {
						className: "ms-actions",
						children: [C && /* @__PURE__ */ p(d, { children: [/* @__PURE__ */ f("button", {
							type: "button",
							className: "ms-button",
							onClick: (e) => i(e.currentTarget),
							children: u.flowA.cta
						}), /* @__PURE__ */ f("button", {
							type: "button",
							className: "ms-button ms-button--primary",
							onClick: (e) => r(e.currentTarget),
							children: u.flowB.cta
						})] }), v && /* @__PURE__ */ f("a", {
							className: "ms-button",
							href: v,
							target: "_blank",
							rel: "noopener noreferrer",
							children: u.agents.openMultica
						})]
					}),
					v && /* @__PURE__ */ f(Fn, {
						show: e.connection.web_url_hint,
						onFix: s
					})
				]
			}),
			!C && /* @__PURE__ */ f(jn, {
				board: e,
				onConnect: () => s(),
				onPrepare: i,
				onNew: r
			}),
			/* @__PURE__ */ p("div", {
				className: "ms-agents-cols",
				children: [/* @__PURE__ */ p("section", {
					className: "ms-card ms-agents-main",
					"aria-label": u.agents.title,
					children: [e.agents.length === 0 && /* @__PURE__ */ f("div", {
						className: "ms-empty",
						children: /* @__PURE__ */ f("p", { children: S.onlineRuntimes > 0 ? u.agents.noAgentsHasRuntime(S.onlineRuntimes) : u.agents.noAgentsNoRuntime })
					}), e.agents.length > 0 && ue(e.agents).map((e) => {
						let t = e.online.length + e.offline.length;
						return t ? /* @__PURE__ */ p("div", {
							className: "ms-agents__group",
							role: "group",
							"aria-labelledby": `ms-ag-${e.key}`,
							children: [
								/* @__PURE__ */ p("h3", {
									id: `ms-ag-${e.key}`,
									className: "ms-agents__title",
									children: [_[e.key], /* @__PURE__ */ f("span", {
										className: "ms-count",
										children: t
									})]
								}),
								e.key === "unsorted" && /* @__PURE__ */ f("p", {
									className: "ms-muted ms-agents__note",
									children: u.agents.unsortedHint
								}),
								e.online.length > 0 && /* @__PURE__ */ f("ul", {
									className: "ms-agent-list",
									children: e.online.map(x)
								}),
								e.offline.length > 0 && (e.online.length ? /* @__PURE__ */ p("details", {
									className: "ms-agents__offline",
									children: [/* @__PURE__ */ f("summary", { children: u.agents.offlineMore(e.offline.length) }), /* @__PURE__ */ f("ul", {
										className: "ms-agent-list",
										children: e.offline.map(x)
									})]
								}) : /* @__PURE__ */ f("ul", {
									className: "ms-agent-list",
									children: e.offline.map(x)
								}))
							]
						}, e.key) : /* @__PURE__ */ f("p", {
							className: "ms-agents__empty",
							children: u.agents.noneIn(_[e.key])
						}, e.key);
					})]
				}), /* @__PURE__ */ p("div", {
					className: "ms-agents-side",
					children: [/* @__PURE__ */ p("section", {
						className: "ms-card",
						"aria-labelledby": "ms-rt-title",
						children: [
							/* @__PURE__ */ f("h3", {
								id: "ms-rt-title",
								className: "ms-card__title",
								children: u.agents.runtimesTitle
							}),
							e.runtimes.length === 0 && /* @__PURE__ */ f("div", {
								className: "ms-empty",
								children: /* @__PURE__ */ f("p", { children: u.agents.noRuntimes })
							}),
							/* @__PURE__ */ f("ul", {
								className: "ms-agent-list",
								children: xr(e.runtimes).map((e) => {
									let t = R(e.new_agent_url), n = u.agents.kinds[e.kind] ?? e.kind;
									return /* @__PURE__ */ p("li", {
										"data-online": e.status === "online",
										children: [
											/* @__PURE__ */ f("span", {
												className: "ms-kind",
												"data-kind": e.kind,
												"aria-hidden": "true",
												children: u.agents.kindIcons[e.kind] ?? "?"
											}),
											/* @__PURE__ */ p("span", { children: [
												/* @__PURE__ */ f("strong", { children: Bt(e) }),
												/* @__PURE__ */ p("small", { children: [e.kind === "unknown" ? /* @__PURE__ */ p(d, { children: [
													n,
													" ",
													/* @__PURE__ */ f("button", {
														type: "button",
														className: "ms-info",
														"aria-label": u.agents.kindInfo,
														"aria-controls": "ms-naming",
														"aria-expanded": h,
														onClick: () => g(!0),
														children: "ⓘ"
													})
												] }) : n, e.last_seen_at && /* @__PURE__ */ p("span", {
													className: "ms-nowrap",
													children: [" · ", u.agents.seen(u.ago(e.last_seen_at))]
												})] }),
												/* @__PURE__ */ f(On, { runtime: e }),
												/* @__PURE__ */ f(An, { runtime: e }),
												t && e.status === "online" && /* @__PURE__ */ f("a", {
													className: "ms-link",
													href: t,
													target: "_blank",
													rel: "noopener noreferrer",
													children: u.agents.newHere
												})
											] }),
											/* @__PURE__ */ p("span", {
												className: "ms-status",
												"data-tone": e.status === "online" ? "ok" : "off",
												children: [/* @__PURE__ */ f("span", {
													className: "ms-dot",
													"aria-hidden": "true"
												}), e.status === "online" ? u.agents.online : e.status === "offline" ? u.agents.offline : u.agents.statusUnknown]
											})
										]
									}, e.id);
								})
							}),
							b && /* @__PURE__ */ p("details", {
								id: "ms-naming",
								className: "ms-agents__naming",
								open: h,
								onToggle: (e) => g(e.currentTarget.open),
								children: [/* @__PURE__ */ f("summary", { children: u.agents.namingTitle }), /* @__PURE__ */ f("p", { children: u.agents.unknownHint })]
							}),
							!R(e.links.new_agent) && /* @__PURE__ */ f(Pn, {
								board: e,
								busy: t,
								onSync: a,
								onConnect: s
							})
						]
					}), /* @__PURE__ */ p("section", {
						className: "ms-card",
						"aria-labelledby": "ms-crew-title",
						children: [/* @__PURE__ */ f("h3", {
							id: "ms-crew-title",
							className: "ms-card__title",
							children: u.chat.crewTitle
						}), e.crew_agents?.length ? /* @__PURE__ */ p(d, { children: [
							/* @__PURE__ */ f("p", {
								className: "ms-muted",
								children: u.chat.crewHint
							}),
							!he(m) && /* @__PURE__ */ f("p", {
								className: "ms-callout",
								children: u.chat.unavailableAll
							}),
							/* @__PURE__ */ f("ul", {
								className: "ms-agent-list",
								children: e.crew_agents.map((e) => /* @__PURE__ */ p("li", { children: [
									/* @__PURE__ */ f("span", {
										className: "ms-avatar",
										"aria-hidden": "true",
										children: Ge(e.name)
									}),
									/* @__PURE__ */ p("span", { children: [/* @__PURE__ */ f("strong", { children: e.name }), e.status && /* @__PURE__ */ f("small", { children: u.chat.botStatus[e.status] ?? e.status })] }),
									he(m) && /* @__PURE__ */ f(yr, {
										agent: e,
										launcher: m,
										onFallback: c
									})
								] }, e.id))
							})
						] }) : /* @__PURE__ */ f("p", {
							className: "ms-muted",
							children: u.chat.crewEmpty
						})]
					})]
				})]
			})
		]
	});
}
// src/RecipeSetup.tsx
function Cr({ board: e, from: t = "connect" }) {
	let n = q(), r = _r(), [i, a] = o(null), [s, c] = o(!1), [l, u] = o(null), d = he(r) ? (e.crew_agents ?? []).flatMap((e) => {
		let t = ge(e);
		return t ? [{
			name: e.name,
			slot: t
		}] : [];
	}) : [], m = d.find((e) => e.slot === l) ?? d[0], h = t === "runtime" ? n.recipeSetup.runtimeMessage : n.recipeSetup.message, g = t === "runtime" ? n.recipeSetup.runtimeHint : n.recipeSetup.hint, _ = (e) => {
		if (!r || !he(r)) a(h);
		else try {
			let t = r.openChat(Je(h, e));
			t && typeof t.catch == "function" && t.catch(() => a(h));
		} catch {
			a(h);
		}
	};
	return /* @__PURE__ */ p("div", {
		className: "ms-aisetup",
		children: [
			/* @__PURE__ */ f("p", {
				className: "ms-muted",
				children: g
			}),
			/* @__PURE__ */ p("div", {
				className: "ms-actions",
				children: [/* @__PURE__ */ f("button", {
					type: "button",
					className: "ms-button",
					onClick: () => _(),
					children: n.recipeSetup.button
				}), d.length > 0 && /* @__PURE__ */ f("button", {
					type: "button",
					className: "ms-button",
					"aria-expanded": s,
					onClick: () => c(!s),
					children: n.aiSetup.toBot
				})]
			}),
			s && m && /* @__PURE__ */ p("div", {
				className: "ms-actions",
				children: [/* @__PURE__ */ p("label", { children: [n.aiSetup.botLabel, /* @__PURE__ */ f("select", {
					value: m.slot,
					onChange: (e) => u(e.target.value),
					children: d.map((e) => /* @__PURE__ */ f("option", {
						value: e.slot,
						children: e.name
					}, e.slot))
				})] }), /* @__PURE__ */ f("button", {
					type: "button",
					className: "ms-button",
					onClick: () => _(m.slot),
					children: n.aiSetup.openInBot()
				})]
			}),
			i && /* @__PURE__ */ p("div", {
				className: "ms-callout",
				role: "status",
				children: [
					/* @__PURE__ */ f("p", { children: n.aiSetup.copyIntro }),
					/* @__PURE__ */ f("pre", {
						className: "ms-file__text",
						children: i
					}),
					/* @__PURE__ */ f(Z, { value: i })
				]
			})
		]
	});
}
// src/Connect.tsx
function wr({ board: e, active: t, onDone: r, prefill: i }) {
	let s = l(), c = q(), u = e.connection, [m, h] = o(u.multica_url || ""), [g, _] = o(u.workspace_id || ""), [v, y] = o(""), [b, x] = o(u.storage || "file"), [S, C] = o(""), [w, T] = o(!1), [E, D] = o(u.web_url || ""), O = a(u.web_url ?? null);
	n(() => {
		let e = O.current;
		O.current = u.web_url ?? null, e !== O.current && D((t) => re(t, e, u.web_url));
	}, [u.web_url]);
	let [k, A] = o("browser"), [j, M] = o(null), N = a(null), P = a(null);
	n(() => {
		t && !m && N.current?.focus();
	}, [t]), n(() => {
		i && (h(i.multicaUrl), D(i.webUrl), i.workspaceId && _(i.workspaceId), N.current?.scrollIntoView({ block: "center" }), N.current?.focus());
	}, [i]);
	let F = async (e) => {
		if (e.preventDefault(), k === "browser") I();
		else {
			T(!0), C("");
			try {
				let e = V("paste", {
					url: m,
					workspace: g,
					pat: v,
					storage: b,
					webUrl: E,
					locale: c.lang
				});
				r((await s.post(`${Y}${e.path}`, e.body)).me_name);
			} catch (e) {
				C(c.connect.nothingSaved(fn(c, e)));
			} finally {
				y(""), T(!1);
			}
		}
	}, I = async () => {
		if (B(m, E)) C(c.friendly("web_url_required")), P.current?.focus();
		else {
			T(!0), C("");
			try {
				let e = V("browser", {
					url: m,
					workspace: g,
					pat: "",
					storage: b,
					webUrl: E,
					locale: c.lang
				}), t = await s.post(`${Y}${e.path}`, e.body);
				M(t), t.login_url && window.open(t.login_url, "_blank", "noopener,noreferrer");
			} catch (e) {
				C(fn(c, e));
			} finally {
				T(!1);
			}
		}
	};
	n(() => {
		if (j?.status !== "waiting" && j?.status !== "exchanging") return;
		let e = window.setInterval(async () => {
			try {
				let e = await s.get(`${Y}/login/status`);
				e.status === "succeeded" ? (M(null), r(e.me_name || c.you)) : e.status === "failed" ? (M(null), C(c.loginError(e.error))) : M(e);
			} catch (e) {
				M(null), C(fn(c, e));
			}
		}, 1500);
		return () => window.clearInterval(e);
	}, [
		s,
		j?.status,
		r,
		c
	]);
	let ee = j?.status === "waiting" || j?.status === "exchanging";
	return /* @__PURE__ */ p("form", {
		onSubmit: F,
		className: "ms-steps",
		children: [
			/* @__PURE__ */ f("p", {
				className: "ms-muted",
				children: c.connect.intro
			}),
			/* @__PURE__ */ p("fieldset", {
				className: "ms-step",
				children: [
					/* @__PURE__ */ p("legend", { children: [/* @__PURE__ */ f("span", {
						className: "ms-step__n",
						"aria-hidden": "true",
						children: "1"
					}), c.connect.step1] }),
					/* @__PURE__ */ p("label", { children: [
						c.connect.urlLabel,
						/* @__PURE__ */ f("input", {
							ref: N,
							value: m,
							onChange: (e) => h(e.target.value),
							placeholder: c.connect.urlPlaceholder,
							inputMode: "url",
							autoComplete: "url",
							required: !0
						}),
						/* @__PURE__ */ f("small", { children: c.connect.urlHint })
					] }),
					/* @__PURE__ */ p("label", { children: [
						c.connect.workspaceLabel,
						/* @__PURE__ */ f("input", {
							value: g,
							onChange: (e) => _(e.target.value),
							placeholder: c.connect.workspacePlaceholder,
							required: !0
						}),
						/* @__PURE__ */ f("small", { children: c.connect.workspaceHint })
					] }),
					/* @__PURE__ */ p("details", {
						className: "ms-more",
						open: !!i || te(m) || void 0,
						children: [/* @__PURE__ */ f("summary", { children: c.login.webUrlToggle }), /* @__PURE__ */ p("label", { children: [
							c.login.webUrlLabel,
							/* @__PURE__ */ f("input", {
								ref: P,
								value: E,
								onChange: (e) => D(e.target.value),
								placeholder: c.login.webUrlPlaceholder,
								inputMode: "url"
							}),
							/* @__PURE__ */ f("small", { children: c.login.webUrlHint })
						] })]
					})
				]
			}),
			/* @__PURE__ */ p("fieldset", {
				className: "ms-step",
				children: [
					/* @__PURE__ */ p("legend", { children: [/* @__PURE__ */ f("span", {
						className: "ms-step__n",
						"aria-hidden": "true",
						children: "2"
					}), k === "browser" ? c.login.stepTitle : c.connect.pasteTitle] }),
					k === "browser" ? /* @__PURE__ */ p(d, { children: [
						/* @__PURE__ */ f("p", {
							className: "ms-muted",
							children: c.login.stepHint
						}),
						ee ? /* @__PURE__ */ p("div", {
							className: "ms-callout",
							role: "status",
							"aria-live": "polite",
							children: [
								/* @__PURE__ */ p("p", {
									className: "ms-login-wait",
									children: [/* @__PURE__ */ f("span", {
										className: "ms-dot",
										"data-tone": "run",
										"aria-hidden": "true"
									}), c.login.waiting]
								}),
								ae(j?.login_url) && /* @__PURE__ */ f("p", {
									className: "ms-muted",
									children: c.login.opens(ae(j?.login_url))
								}),
								/* @__PURE__ */ p("div", {
									className: "ms-actions",
									children: [j?.login_url && /* @__PURE__ */ f("button", {
										type: "button",
										className: "ms-button",
										onClick: () => window.open(j.login_url, "_blank", "noopener,noreferrer"),
										children: c.login.reopen
									}), /* @__PURE__ */ f("button", {
										type: "button",
										className: "ms-button",
										onClick: () => {
											s.post(`${Y}/login/cancel`, {}).finally(() => M(null));
										},
										children: c.login.cancel
									})]
								})
							]
						}) : /* @__PURE__ */ f("div", {
							className: "ms-actions",
							children: /* @__PURE__ */ p("button", {
								type: "submit",
								className: "ms-button ms-button--primary ms-button--large",
								disabled: w,
								children: [c.login.primary, " ↗"]
							})
						}),
						/* @__PURE__ */ f("button", {
							type: "button",
							className: "ms-link",
							onClick: () => {
								A("paste"), C("");
							},
							disabled: ee,
							children: c.login.pasteToggle
						})
					] }) : /* @__PURE__ */ p(d, { children: [/* @__PURE__ */ p("label", { children: [c.connect.patLabel, /* @__PURE__ */ f("input", {
						type: "password",
						autoComplete: "off",
						spellCheck: !1,
						value: v,
						onChange: (e) => y(e.target.value),
						placeholder: c.connect.patPlaceholder,
						required: !0
					})] }), /* @__PURE__ */ f("button", {
						type: "button",
						className: "ms-link",
						onClick: () => {
							A("browser"), C("");
						},
						children: c.login.pasteBack
					})] }),
					/* @__PURE__ */ p("div", {
						className: "ms-choice",
						role: "radiogroup",
						"aria-label": c.connect.storageLabel,
						children: [/* @__PURE__ */ p("label", {
							"data-checked": b === "file",
							children: [/* @__PURE__ */ f("input", {
								type: "radio",
								name: "storage",
								checked: b === "file",
								onChange: () => x("file")
							}), /* @__PURE__ */ p("span", { children: [/* @__PURE__ */ f("strong", { children: c.connect.storageFile }), /* @__PURE__ */ f("small", { children: c.connect.storageFileHint })] })]
						}), /* @__PURE__ */ p("label", {
							"data-checked": b === "memory",
							children: [/* @__PURE__ */ f("input", {
								type: "radio",
								name: "storage",
								checked: b === "memory",
								onChange: () => x("memory")
							}), /* @__PURE__ */ p("span", { children: [/* @__PURE__ */ f("strong", { children: c.connect.storageMemory }), /* @__PURE__ */ f("small", { children: c.connect.storageMemoryHint })] })]
						})]
					})
				]
			}),
			/* @__PURE__ */ p("fieldset", {
				className: "ms-step",
				children: [
					/* @__PURE__ */ p("legend", { children: [/* @__PURE__ */ f("span", {
						className: "ms-step__n",
						"aria-hidden": "true",
						children: "3"
					}), c.connect.step3] }),
					/* @__PURE__ */ f("p", {
						className: "ms-muted",
						children: k === "browser" ? c.connect.checkBrowser : c.connect.checkPaste
					}),
					k === "paste" && /* @__PURE__ */ f("div", {
						className: "ms-actions",
						children: /* @__PURE__ */ f("button", {
							type: "submit",
							className: "ms-button ms-button--primary",
							disabled: w,
							children: w ? c.connect.checking : c.connect.save
						})
					}),
					S && /* @__PURE__ */ f("p", {
						className: "ms-callout ms-callout--fail",
						role: "alert",
						children: S
					})
				]
			})
		]
	});
}
function Tr({ connection: e, onSaved: t }) {
	let n = l(), r = q(), [i, a] = o(!1), [s, c] = o(""), [u, m] = o(!1), [h, g] = o("");
	return /* @__PURE__ */ p("div", {
		className: "ms-fact",
		children: [/* @__PURE__ */ f("dt", { children: r.connect.webUrl }), /* @__PURE__ */ f("dd", { children: i ? /* @__PURE__ */ p("form", {
			className: "ms-inline-edit",
			onSubmit: async (i) => {
				i.preventDefault(), m(!0), g("");
				try {
					let r = await n.post(`${Y}/connection/web_url`, {
						web_url: s,
						user_confirmed: !0
					});
					a(!1), t(r.web_url || e.multica_url || "");
				} catch (e) {
					g(fn(r, e));
				} finally {
					m(!1);
				}
			},
			children: [
				/* @__PURE__ */ f("input", {
					"aria-label": r.connect.webUrl,
					value: s,
					onChange: (e) => c(e.target.value),
					placeholder: r.login.webUrlPlaceholder,
					inputMode: "url",
					autoFocus: !0
				}),
				/* @__PURE__ */ f("button", {
					type: "submit",
					className: "ms-button ms-button--small ms-button--primary",
					disabled: u,
					children: r.connect.webUrlSave
				}),
				/* @__PURE__ */ f("button", {
					type: "button",
					className: "ms-button ms-button--small",
					disabled: u,
					onClick: () => {
						a(!1), g("");
					},
					children: r.connect.webUrlCancel
				}),
				/* @__PURE__ */ f("small", { children: r.connect.webUrlHelp }),
				h && /* @__PURE__ */ f("small", {
					className: "ms-fact__note",
					role: "alert",
					children: h
				})
			]
		}) : /* @__PURE__ */ p(d, { children: [
			e.web_url ? /* @__PURE__ */ f("code", { children: e.web_url }) : /* @__PURE__ */ f("span", {
				className: "ms-muted",
				children: r.connect.webUrlNotSet
			}),
			" ",
			/* @__PURE__ */ f("button", {
				type: "button",
				className: "ms-link",
				onClick: () => {
					c(e.web_url || ""), a(!0);
				},
				children: r.connect.webUrlEdit
			}),
			e.web_url_hint && /* @__PURE__ */ f("small", {
				className: "ms-fact__note",
				children: r.connect.webUrlHint
			})
		] }) })]
	});
}
function Er({ board: e, active: t, busy: n, prefill: r, onDone: i, onDisconnect: a, onWebUrlSaved: o, onDeploy: s }) {
	let c = q(), l = e.connection, u = l.status !== "not_connected";
	return /* @__PURE__ */ p(d, { children: [
		u && /* @__PURE__ */ p("section", {
			className: "ms-card ms-current",
			"aria-labelledby": "ms-current-title",
			children: [/* @__PURE__ */ f("h3", {
				id: "ms-current-title",
				className: "ms-card__title",
				children: c.connect.currentTitle
			}), /* @__PURE__ */ p("dl", {
				className: "ms-facts",
				children: [
					/* @__PURE__ */ p("div", {
						className: "ms-fact",
						children: [/* @__PURE__ */ f("dt", { children: c.connect.urlLabel }), /* @__PURE__ */ f("dd", { children: /* @__PURE__ */ f("code", { children: l.multica_url ?? "—" }) })]
					}),
					/* @__PURE__ */ f(Tr, {
						connection: l,
						onSaved: o
					}),
					oe(e) && /* @__PURE__ */ p("div", {
						className: "ms-fact",
						children: [/* @__PURE__ */ f("dt", { children: c.connect.workspaceName }), /* @__PURE__ */ f("dd", { children: oe(e) })]
					}),
					/* @__PURE__ */ p("div", {
						className: "ms-fact",
						children: [/* @__PURE__ */ f("dt", { children: c.connect.workspaceLabel }), /* @__PURE__ */ f("dd", { children: /* @__PURE__ */ f("code", { children: l.workspace_id ?? "—" }) })]
					}),
					/* @__PURE__ */ p("div", {
						className: "ms-fact",
						children: [/* @__PURE__ */ f("dt", { children: c.connect.signedInAs }), /* @__PURE__ */ p("dd", { children: [l.me_name || "—", l.me_known === !1 && /* @__PURE__ */ f("small", {
							className: "ms-fact__note",
							children: c.connect.meUnknown
						})] })]
					}),
					/* @__PURE__ */ p("div", {
						className: "ms-fact",
						children: [/* @__PURE__ */ f("dt", { children: c.connect.lastSync }), /* @__PURE__ */ f("dd", { children: In(c, l.last_sync_at) })]
					})
				]
			})]
		}),
		/* @__PURE__ */ f(wr, {
			board: e,
			active: t,
			onDone: i,
			prefill: r
		}),
		/* @__PURE__ */ p("section", {
			className: "ms-card ms-fromzero",
			"aria-labelledby": "ms-fromzero-title",
			children: [
				/* @__PURE__ */ f("h3", {
					id: "ms-fromzero-title",
					className: "ms-card__title",
					children: c.dw.fromZeroTitle
				}),
				/* @__PURE__ */ f("p", {
					className: "ms-muted",
					children: c.dw.fromZeroBody
				}),
				/* @__PURE__ */ f("div", {
					className: "ms-paths ms-paths--stack",
					children: ["private", "public"].map((e) => /* @__PURE__ */ f("button", {
						type: "button",
						className: "ms-path ms-path--choice",
						onClick: (t) => s(e, t.currentTarget),
						children: /* @__PURE__ */ p("span", { children: [
							/* @__PURE__ */ f("strong", { children: c.dw.flows[e].title }),
							/* @__PURE__ */ f("small", { children: c.dw.flows[e].pick }),
							/* @__PURE__ */ p("small", {
								className: "ms-path__facts",
								children: [
									/* @__PURE__ */ f("b", { children: c.flowA.timeLabel }),
									" ",
									c.dw.flows[e].time
								]
							})
						] })
					}, e))
				}),
				/* @__PURE__ */ f(vr, {
					board: e,
					flows: ["private", "public"]
				}),
				/* @__PURE__ */ f(Cr, { board: e })
			]
		}),
		/* @__PURE__ */ f(Fr, { board: e }),
		u && /* @__PURE__ */ p("div", {
			className: "ms-danger-zone",
			children: [/* @__PURE__ */ p("div", { children: [/* @__PURE__ */ f("strong", { children: c.connect.dangerTitle }), /* @__PURE__ */ f("p", {
				className: "ms-muted",
				children: c.connect.dangerBody
			})] }), /* @__PURE__ */ f("button", {
				type: "button",
				className: "ms-button ms-button--danger",
				disabled: n,
				onClick: a,
				children: c.connect.dangerTitle
			})]
		})
	] });
}
function Dr({ board: e, onOpen: t }) {
	let n = q(), { connection: r, counts: i } = e, a = r.status === "connected" ? n.pill.connected(oe(e), i.agents_online ?? e.agents.filter((e) => e.runtime?.status === "online").length) : r.status === "not_available" ? n.pill.unreachable : n.pill.notConnected;
	return /* @__PURE__ */ p("button", {
		type: "button",
		className: "ms-pill",
		"data-status": r.status,
		onClick: t,
		"aria-label": `${n.pill.label}: ${a}`,
		"aria-haspopup": "dialog",
		children: [
			/* @__PURE__ */ f("span", {
				className: "ms-dot",
				"aria-hidden": "true"
			}),
			/* @__PURE__ */ f("span", { children: a }),
			/* @__PURE__ */ f("span", {
				className: "ms-pill__chev",
				"aria-hidden": "true",
				children: "›"
			})
		]
	});
}
function Or({ onConnect: e }) {
	let t = q();
	return /* @__PURE__ */ p("section", {
		className: "ms-off",
		"aria-labelledby": "ms-off-title",
		children: [
			/* @__PURE__ */ f("h1", {
				id: "ms-off-title",
				children: t.off.title
			}),
			/* @__PURE__ */ f("p", {
				className: "ms-off__body",
				children: t.off.body
			}),
			/* @__PURE__ */ f("div", {
				className: "ms-paths ms-paths--one",
				children: /* @__PURE__ */ p("article", {
					className: "ms-path",
					"data-primary": "true",
					children: [
						/* @__PURE__ */ f("h2", { children: t.off.existingTitle }),
						/* @__PURE__ */ f("p", { children: t.off.existingBody }),
						/* @__PURE__ */ p("button", {
							type: "button",
							className: "ms-button ms-button--primary ms-button--large",
							onClick: e,
							children: [t.off.existingCta, " →"]
						})
					]
				})
			}),
			/* @__PURE__ */ f("p", {
				className: "ms-muted ms-later",
				children: t.off.newLater
			})
		]
	});
}
var kr = "agent-space-multica.guide-dismissed", Ar = () => {
	try {
		let e = JSON.parse(localStorage.getItem(kr) || "null");
		return Array.isArray(e) ? e.map(String) : null;
	} catch {
		return null;
	}
}, jr = {
	ok: "ok",
	not_approved: "warn",
	bot_not_selected: "warn",
	rate_limited: "warn",
	error: "fail"
}, Mr = (e) => typeof location > "u" ? null : Re(e.integrations?.approve_at, location.origin);
function Nr({ item: e, showAt: t }) {
	let n = q(), r = n.guide.items[e.key];
	return /* @__PURE__ */ p("li", { children: [/* @__PURE__ */ p("span", { children: [
		/* @__PURE__ */ f("strong", { children: r?.title ?? e.key }),
		/* @__PURE__ */ f("small", { children: r?.body ?? n.guide.other(e.permission) }),
		e.status === "bot_not_selected" && /* @__PURE__ */ f("small", {
			className: "ms-guide__todo",
			children: n.guide.botHint
		}),
		t && e.at && /* @__PURE__ */ f("small", { children: n.guide.lastTried(n.ago(e.at)) })
	] }), /* @__PURE__ */ p("span", {
		className: "ms-status",
		"data-tone": jr[e.status] ?? "off",
		children: [/* @__PURE__ */ f("span", {
			className: "ms-dot",
			"aria-hidden": "true"
		}), n.guide.status[e.status] ?? e.status]
	})] });
}
function Pr({ board: e, compact: t }) {
	let n = q(), [r, i] = o(Ar), a = Pe(e.integrations, r);
	if (!a) return null;
	if (t) return /* @__PURE__ */ f("p", {
		className: "ms-muted ms-later",
		children: n.guide.afterConnect(Fe(e.integrations, a).length)
	});
	let s = Mr(e);
	return /* @__PURE__ */ p("section", {
		className: "ms-card ms-guide",
		"aria-labelledby": "ms-guide-title",
		children: [
			a === "intro" && /* @__PURE__ */ f("p", {
				className: "ms-eyebrow",
				children: n.guide.eyebrow
			}),
			/* @__PURE__ */ f("h2", {
				id: "ms-guide-title",
				className: "ms-card__title",
				children: a === "missing" ? n.guide.titleMissing : n.guide.title
			}),
			/* @__PURE__ */ f("p", {
				className: "ms-muted",
				children: a === "missing" ? n.guide.bodyMissing : n.guide.body
			}),
			/* @__PURE__ */ p("dl", {
				className: "ms-who",
				"data-needs": "true",
				children: [/* @__PURE__ */ p("div", { children: [/* @__PURE__ */ f("dt", { children: n.wiz.who }), /* @__PURE__ */ f("dd", { children: n.guide.meta.who })] }), /* @__PURE__ */ p("div", { children: [/* @__PURE__ */ f("dt", { children: n.wiz.confirm }), /* @__PURE__ */ f("dd", { children: n.guide.meta.confirm })] })]
			}),
			/* @__PURE__ */ f("ul", {
				className: "ms-guide__list",
				children: Fe(e.integrations, a).map((e) => /* @__PURE__ */ f(Nr, { item: e }, e.key))
			}),
			/* @__PURE__ */ p("div", {
				className: "ms-actions",
				children: [s && /* @__PURE__ */ f("a", {
					className: "ms-button ms-button--primary",
					href: s,
					children: n.guide.open
				}), /* @__PURE__ */ f("button", {
					type: "button",
					className: "ms-button",
					onClick: () => {
						let t = Ie(e.integrations);
						try {
							localStorage.setItem(kr, JSON.stringify(t));
						} catch {}
						i(t);
					},
					children: n.guide.dismiss
				})]
			})
		]
	});
}
function Fr({ board: e }) {
	let t = q(), n = Ne(e.integrations);
	if (!n.length) return null;
	let r = Mr(e), i = n.filter((e) => Me.has(e.status)).length, a = e.integrations?.last_error ?? null;
	return /* @__PURE__ */ p("details", {
		className: "ms-card ms-guide ms-guide--status",
		open: i > 0 || !!a || void 0,
		children: [
			/* @__PURE__ */ p("summary", {
				className: "ms-card__title",
				children: [t.guide.statusTitle, i > 0 && /* @__PURE__ */ f("span", {
					className: "ms-count",
					children: i
				})]
			}),
			/* @__PURE__ */ f("p", {
				className: "ms-muted",
				children: t.guide.statusHint
			}),
			a && /* @__PURE__ */ f("p", {
				className: "ms-callout ms-callout--warn",
				role: "status",
				children: t.guide.lastError(t.guide.errorSteps[a.step ?? ""] ?? a.step ?? "", a.error, t.ago(a.at))
			}),
			/* @__PURE__ */ f("ul", {
				className: "ms-guide__list",
				children: n.map((e) => /* @__PURE__ */ f(Nr, {
					item: e,
					showAt: !0
				}, e.key))
			}),
			r && /* @__PURE__ */ f("div", {
				className: "ms-actions",
				children: /* @__PURE__ */ f("a", {
					className: "ms-button",
					href: r,
					children: t.guide.open
				})
			})
		]
	});
}
function Ir({ connection: e, syncing: t, onSyncNow: r, onInterval: i, onFeedback: a }) {
	let s = q(), [, c] = o(0);
	n(() => {
		let e = window.setInterval(() => c((e) => e + 1), 1e3);
		return () => window.clearInterval(e);
	}, []);
	let l = e.last_sync_at ? In(s, e.last_sync_at) : null, u = Be(e), m = Ve(e), h = g(e);
	return /* @__PURE__ */ p("div", {
		className: "ms-syncbar",
		role: "group",
		"aria-label": s.sync.label,
		children: [
			/* @__PURE__ */ f("span", {
				className: "ms-syncbar__last",
				"aria-live": "off",
				children: l ? s.sync.last(l) : s.sync.never
			}),
			/* @__PURE__ */ f("span", {
				"aria-hidden": "true",
				children: "·"
			}),
			/* @__PURE__ */ p("label", {
				className: "ms-syncbar__every",
				children: [s.sync.every, /* @__PURE__ */ f("select", {
					value: u,
					"aria-label": s.sync.label,
					"aria-describedby": "ms-sync-hint",
					onChange: (e) => i(Number(e.target.value)),
					children: m.map((e) => /* @__PURE__ */ f("option", {
						value: e,
						children: s.sync.choices[e] ?? `${e} s`
					}, e))
				})]
			}),
			/* @__PURE__ */ f("span", {
				"aria-hidden": "true",
				children: "·"
			}),
			/* @__PURE__ */ p("button", {
				type: "button",
				className: "ms-button ms-button--small",
				disabled: t,
				"aria-busy": t,
				onClick: r,
				children: [t && /* @__PURE__ */ f("span", {
					className: "ms-dot ms-syncbar__spin",
					"data-tone": "run",
					"aria-hidden": "true"
				}), t ? s.sync.syncing : s.sync.now]
			}),
			a && h !== null && /* @__PURE__ */ p(d, { children: [/* @__PURE__ */ f("span", {
				"aria-hidden": "true",
				children: "·"
			}), /* @__PURE__ */ p("label", {
				className: "ms-syncbar__every",
				title: s.feedback.settingHelp,
				children: [s.feedback.title, /* @__PURE__ */ p("select", {
					value: h ? "on" : "off",
					"aria-label": s.feedback.title,
					onChange: (e) => a(e.target.value === "on"),
					children: [/* @__PURE__ */ f("option", {
						value: "on",
						children: s.feedback.on
					}), /* @__PURE__ */ f("option", {
						value: "off",
						children: s.feedback.off
					})]
				})]
			})] }),
			/* @__PURE__ */ f("small", {
				id: "ms-sync-hint",
				className: "ms-syncbar__hint",
				children: s.sync.hint
			})
		]
	});
}
// src/instanceType.ts
var Lr = /^[a-z][a-z0-9-]*[0-9][a-z0-9-]*\.[a-z0-9][a-z0-9-]*$/, Rr = /^(a1|[a-z]+[0-9]+[a-z]*g[a-z]*)\./, zr = (e) => Rr.test(e.trim());
function Br(e) {
	let t = e.trim();
	return t ? Lr.test(t) ? null : "instanceType" : "missing";
}
// src/cfnGuide.ts
var Vr = "my-deploy.json", Hr = {
	ec2: ["agentcore-bridge", "ec2-runner"],
	agentcore: ["agentcore-bridge"]
}, Ur = "~/agent-space-deploy", Wr = "agentcore-bridge/deployment/provision.sh", Gr = "\"${KIROCREW_HOME:-$HOME/.kiro/crew}/apps/agent-space-multica/deploy";
function Kr(e) {
	return `mkdir -p ${Ur} && cp -R ${Hr[e].map((e) => `${Gr}/${e}"`).join(" ")} ${Ur}/ && cd ${Ur}`;
}
var qr = {
	awsProfile: "",
	region: "",
	expectedAccount: "",
	ownerTag: "",
	deploymentName: "",
	purpose: "main",
	multicaServerUrl: "",
	workspaceId: "",
	sharedWith: "none",
	modelId: "",
	foundationModelId: "",
	vpcId: "",
	subnetId: "",
	vpcDnsCidr: "",
	apiSgId: "",
	apiPort: "80",
	instanceType: "",
	patSecretArn: ""
}, Jr = {
	region: /^[a-z]{2}(-[a-z]+)+-[0-9]$/,
	expectedAccount: /^[0-9]{12}$/,
	deploymentName: /^[a-z0-9]([a-z0-9-]{0,18}[a-z0-9])?$/,
	purpose: /^[a-z0-9]([a-z0-9-]{0,18}[a-z0-9])?$/,
	multicaServerUrl: /^https?:\/\/[A-Za-z0-9.-]+(:[0-9]{1,5})?\/?$/,
	workspaceId: /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/,
	sharedWith: /^none$|^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}(,[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})*$/,
	modelId: /^[A-Za-z0-9.:_-]+$/,
	foundationModelId: /^[A-Za-z0-9.:_-]+$/,
	vpcId: /^vpc-[0-9a-f]{8,17}$/,
	subnetId: /^subnet-[0-9a-f]{8,17}$/,
	vpcDnsCidr: /^[0-9]{1,3}(\.[0-9]{1,3}){3}\/32$/,
	apiSgId: /^$|^sg-[0-9a-f]{8,17}$/,
	apiPort: /^[0-9]{1,5}$/,
	instanceType: Lr,
	patSecretArn: /^arn:aws[a-z-]*:secretsmanager:[a-z0-9-]+:[0-9]{12}:secret:.+$/
}, Yr = [
	"awsProfile",
	"region",
	"expectedAccount",
	"ownerTag",
	"deploymentName",
	"purpose",
	"multicaServerUrl",
	"workspaceId",
	"modelId",
	"foundationModelId",
	"vpcId",
	"subnetId",
	"vpcDnsCidr"
], Xr = {
	agentcore: "t3.small",
	ec2: "t3.medium"
};
function Zr(e, t) {
	return `${e === "ec2" ? "ec2" : "agentcore"}-${t.deploymentName || "<deployment>"}-rt-${t.purpose || "<purpose>"}`;
}
var Qr = /^https?:\/\/(localhost(\.[A-Za-z0-9.-]*)?|127(\.[0-9]{1,3}){3}|0\.0\.0\.0|\[::1?\])(:[0-9]{1,5})?(\/.*)?$/i;
function $r(e) {
	let t = {};
	for (let n of Object.keys(e)) {
		let r = e[n].trim();
		if (!r) {
			Yr.includes(n) && (t[n] = "missing");
			continue;
		}
		if (n === "multicaServerUrl" && Qr.test(r)) {
			t[n] = "loopback";
			continue;
		}
		let i = Jr[n];
		i && !i.test(r) && (t[n] = "invalid");
	}
	return t;
}
var ei = (e, t) => e.trim() || `<${t}>`;
function ti(e, t) {
	let n = t.deploymentName.trim(), r = t.purpose.trim() || "main";
	return {
		PLATFORM: e,
		AWS_PROFILE: ei(t.awsProfile, "aws-profile"),
		REGION: ei(t.region, "region"),
		EXPECTED_ACCOUNT: ei(t.expectedAccount, "account-id"),
		EXPECTED_CALLER_ARN: "",
		OWNER_TAG: ei(t.ownerTag, "owner-tag"),
		DEPLOYMENT_NAME: ei(n, "deployment-name"),
		PURPOSE: r,
		EXPIRES_DAYS: "30",
		MULTICA_SERVER_URL: ei(t.multicaServerUrl, "multica-url"),
		MULTICA_APP_URL: "",
		MULTICA_WORKSPACE_ID: ei(t.workspaceId, "workspace-id"),
		SHARED_WITH: t.sharedWith.trim() || "none",
		MODEL_ID: ei(t.modelId, "inference-profile-id"),
		FOUNDATION_MODEL_ID: ei(t.foundationModelId, "foundation-model-id"),
		VPC_ID: ei(t.vpcId, "vpc-id"),
		SUBNET_ID: ei(t.subnetId, "subnet-id"),
		VPC_DNS_CIDR: ei(t.vpcDnsCidr, "vpc-dns-ip/32"),
		MULTICA_API_SG_ID: t.apiSgId.trim(),
		MULTICA_API_PORT: t.apiPort.trim() || "80",
		INSTANCE_TYPE: t.instanceType.trim() || Xr[e],
		PAT_SECRET_NAME: `asx/${e}/${n || "<deployment-name>"}-${r}/owner-pat`,
		PAT_SECRET_ARN: t.patSecretArn.trim()
	};
}
function ni(e, t) {
	return JSON.stringify(ti(e, t), null, 2) + "\n";
}
function ri(e, t) {
	let n = (e) => `bash ${Wr} ${Vr} ${e}`;
	return [
		{
			key: "getFiles",
			command: Kr(e)
		},
		{
			key: "whoami",
			command: `aws sts get-caller-identity --profile ${t.awsProfile.trim() || "<aws-profile>"}`
		},
		{
			key: "check",
			command: n("check")
		},
		{
			key: "deploy",
			command: n("deploy")
		},
		{
			key: "a",
			command: n("a")
		},
		{
			key: "b3",
			command: n("b3")
		},
		...e === "agentcore" ? [{
			key: "b",
			command: n("b")
		}] : [],
		{
			key: "c",
			command: n("c")
		},
		{
			key: "net",
			command: n("net")
		},
		{
			key: "verify",
			command: n("verify")
		},
		{
			key: "cleanup",
			command: n("cleanup")
		}
	];
}
function ii(e) {
	let t = Jr.region.test(e.region.trim()) ? e.region.trim() : "";
	if (!t) return [];
	let n = `https://${t}.console.aws.amazon.com`;
	return [
		{
			key: "stacks",
			url: `${n}/cloudformation/home?region=${t}#/stacks?filteringText=asx-acd-`
		},
		{
			key: "create",
			url: `${n}/cloudformation/home?region=${t}#/stacks/create`
		},
		{
			key: "secrets",
			url: `${n}/secretsmanager/listsecrets?region=${t}`
		},
		{
			key: "models",
			url: `${n}/bedrock/home?region=${t}#/inference-profiles`
		},
		{
			key: "subnets",
			url: `${n}/vpcconsole/home?region=${t}#subnets:`
		}
	];
}
// src/fromZeroPlan.ts
var ai = {
	deploymentName: "demo",
	adminEmail: "",
	exposure: "private",
	region: "us-west-2",
	profile: "",
	instanceType: "t3.medium",
	domainName: "",
	certificateArn: "",
	allowedCidrs: "",
	smtpHost: "",
	smtpPort: "587",
	smtpUsername: "",
	smtpFromEmail: "",
	smtpPasswordSecretArn: ""
}, oi = [
	["DeploymentName", "deploymentName"],
	["AdminEmail", "adminEmail"],
	["ExposureMode", "exposure"],
	["InstanceType", "instanceType"],
	["DomainName", "domainName"],
	["CertificateArn", "certificateArn"],
	["AllowedCidrs", "allowedCidrs"],
	["SmtpHost", "smtpHost"],
	["SmtpPort", "smtpPort"],
	["SmtpUsername", "smtpUsername"],
	["SmtpFromEmail", "smtpFromEmail"],
	["SmtpPasswordSecretArn", "smtpPasswordSecretArn"]
], si = [
	"25",
	"465",
	"587",
	"2465",
	"2587"
], ci = {
	DeploymentName: /^[a-z][a-z0-9-]{2,30}$/,
	AdminEmail: /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/,
	DomainName: /^$|^([a-z0-9-]+\.)+[a-z]{2,}$/,
	CertificateArn: /^$|^arn:aws[a-z-]*:acm:[a-z0-9-]+:\d{12}:certificate\/[0-9a-f-]+$/,
	SmtpHost: /^[A-Za-z0-9.-]*$/,
	SmtpUsername: /^[A-Za-z0-9@._+=-]*$/,
	SmtpFromEmail: /^$|^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/,
	SmtpPasswordSecretArn: /^$|^arn:aws[a-z-]*:secretsmanager:[a-z0-9-]+:\d{12}:secret:.+$/
}, li = /^[a-z]{2}(-[a-z]+)+-\d$/, ui = /^[A-Za-z0-9_.+-]{1,64}$/, di = /^(25[0-5]|2[0-4]\d|1?\d?\d)(\.(25[0-5]|2[0-4]\d|1?\d?\d)){3}\/([0-9]|[12]\d|3[0-2])$/, fi = (e) => e.split(/[\s,]+/).map((e) => e.trim()).filter(Boolean);
function pi(e) {
	let t = {};
	ci.DeploymentName.test(e.deploymentName) || (t.deploymentName = "name"), ci.AdminEmail.test(e.adminEmail) || (t.adminEmail = e.adminEmail && e.adminEmail !== e.adminEmail.toLowerCase() ? "lowercase" : "email"), li.test(e.region) || (t.region = "region"), ui.test(e.profile) || (t.profile = "profile");
	let n = Br(e.instanceType);
	return n && (t.instanceType = n), e.exposure === "public" && (e.domainName && ci.DomainName.test(e.domainName) || (t.domainName = "domain"), !e.certificateArn || !ci.CertificateArn.test(e.certificateArn) ? t.certificateArn = "certificate" : e.certificateArn.split(":")[3] !== e.region && (t.certificateArn = "certificateRegion"), fi(e.allowedCidrs).some((e) => !di.test(e)) && (t.allowedCidrs = "cidr")), e.smtpHost && (ci.SmtpHost.test(e.smtpHost) || (t.smtpHost = "smtpHost"), e.smtpFromEmail && ci.SmtpFromEmail.test(e.smtpFromEmail) || (t.smtpFromEmail = "email"), ci.SmtpUsername.test(e.smtpUsername) || (t.smtpUsername = "smtpUsername"), ci.SmtpPasswordSecretArn.test(e.smtpPasswordSecretArn) || (t.smtpPasswordSecretArn = "secretArn")), t;
}
function mi(e) {
	let t = /* @__PURE__ */ new Set();
	return e.exposure === "private" && [
		"DomainName",
		"CertificateArn",
		"AllowedCidrs"
	].forEach((e) => t.add(e)), e.smtpHost || [
		"SmtpHost",
		"SmtpPort",
		"SmtpUsername",
		"SmtpFromEmail",
		"SmtpPasswordSecretArn"
	].forEach((e) => t.add(e)), oi.filter(([n, r]) => !t.has(n) && (e[r] !== "" || n === "ExposureMode")).map(([t, n]) => ({
		ParameterKey: t,
		ParameterValue: t === "AllowedCidrs" ? fi(e.allowedCidrs).join(",") : String(e[n])
	}));
}
var hi = "multica-params.json", gi = "deploy/multica-control-plane", _i = "~/multica-control-plane", vi = "bash multica-cp.sh", yi = "http://127.0.0.1:3000", bi = "http://127.0.0.1:8080";
function xi(e) {
	let t = `--profile ${e.profile || "<your-profile>"} --region ${e.region}`, n = `multica-${e.deploymentName}`;
	return {
		getFiles: `cp -R "\${KIROCREW_HOME:-$HOME/.kiro/crew}/apps/agent-space-multica/${gi}" ${_i} && cd ${_i}`,
		whoami: `aws sts get-caller-identity --profile ${e.profile || "<your-profile>"}`,
		deploy: `${vi} ${hi} deploy ${t}`,
		verify: `${vi} ${hi} verify ${t}`,
		cleanup: `${vi} ${hi} cleanup ${t}`,
		instanceId: `aws cloudformation describe-stacks --stack-name ${n} --query "Stacks[0].Outputs[?OutputKey=='InstanceId'].OutputValue" --output text ${t}`,
		forwardWeb: `aws ssm start-session --target <instance-id> --document-name AWS-StartPortForwardingSession --parameters '{"portNumber":["3000"],"localPortNumber":["3000"]}' ${t}`,
		forwardApi: `aws ssm start-session --target <instance-id> --document-name AWS-StartPortForwardingSession --parameters '{"portNumber":["8080"],"localPortNumber":["8080"]}' ${t}`,
		loginCode: `aws ssm start-session --target <instance-id> ${t}`,
		loginCodeOnHost: "sudo bash -c 'cd /srv/multica/config && docker compose logs backend | grep \"Verification code for\"'",
		dnsTarget: `aws cloudformation describe-stacks --stack-name ${n} --query "Stacks[0].Outputs[?OutputKey=='LoadBalancerDnsName'].OutputValue" --output text ${t}`
	};
}
var Si = (e) => `https://${e}.console.aws.amazon.com/cloudformation/home?region=${encodeURIComponent(e)}#/stacks/create`;
function Ci(e) {
	return e.exposure === "public" ? {
		multicaUrl: `https://${e.domainName}`,
		webUrl: `https://${e.domainName}`
	} : {
		multicaUrl: bi,
		webUrl: yi
	};
}
// src/wizardPlan.ts
var wi = [
	"private",
	"public",
	"ec2",
	"agentcore"
], Ti = (e) => e === "private" || e === "public", Ei = (e) => e === "agentcore" ? "agentcore" : "ec2", Di = [
	{
		id: "c1",
		stage: "prepare",
		where: "terminal",
		common: !0
	},
	{
		id: "c2",
		stage: "prepare",
		where: "terminal",
		fields: ["profile", "region"],
		common: !0
	},
	{
		id: "c3",
		stage: "prepare",
		where: "terminal",
		fields: ["account"],
		common: !0
	}
], Oi = [
	"c1",
	"c2",
	"c3"
], Q = (e, t, n, r) => r ? {
	id: e,
	stage: t,
	where: n,
	fields: r
} : {
	id: e,
	stage: t,
	where: n
}, ki = [Q("mName", "fill", "app", ["deploymentName", "adminEmail"])], Ai = [
	Q("mSize", "fill", "app", ["instanceType"]),
	Q("mFiles", "deploy", "terminal"),
	Q("mParams", "deploy", "app"),
	Q("mDeploy", "deploy", "terminal")
], ji = [
	Q("rOwner", "prepare", "web"),
	Q("rMultica", "fill", "app", ["multicaServerUrl", "workspaceId"]),
	Q("rShare", "fill", "app", ["sharedWith"]),
	Q("rNames", "fill", "app", [
		"deploymentName",
		"purpose",
		"ownerTag"
	]),
	Q("rModel", "fill", "console", ["modelId", "foundationModelId"]),
	Q("rNetwork", "fill", "console", [
		"vpcId",
		"subnetId",
		"vpcDnsCidr"
	]),
	Q("rEntry", "fill", "app", [
		"entry",
		"apiSgId",
		"apiPort"
	]),
	Q("rSize", "fill", "app", ["instanceType"]),
	Q("rFiles", "deploy", "terminal"),
	Q("rCheck", "deploy", "terminal"),
	Q("rA", "deploy", "terminal"),
	Q("rB3", "deploy", "terminal", ["patSecretArn"])
], Mi = [
	Q("rC", "deploy", "terminal"),
	Q("rNet", "live", "terminal"),
	Q("rVerify", "verify", "terminal")
], Ni = {
	private: [
		Q("what", "prepare", "app"),
		...Di,
		...ki,
		...Ai,
		Q("mVerify", "verify", "terminal"),
		Q("mInstanceId", "connect", "terminal", ["instanceId"]),
		Q("mForward", "connect", "terminal"),
		Q("mLogin", "connect", "web"),
		Q("mWorkspace", "connect", "web", ["workspaceId"])
	],
	public: [
		Q("what", "prepare", "app"),
		...Di,
		...ki,
		Q("mDomain", "fill", "app", ["domainName"]),
		Q("mCert", "fill", "console", ["certificateArn"]),
		Q("mCidrs", "fill", "app", ["allowedCidrs", "noWafOk"]),
		Q("mSmtp", "fill", "console", [
			"smtpHost",
			"smtpPort",
			"smtpUsername",
			"smtpFromEmail",
			"smtpPasswordSecretArn"
		]),
		...Ai,
		Q("mDnsPoint", "live", "dns"),
		Q("mDnsWait", "live", "web"),
		Q("mVerify", "verify", "terminal"),
		Q("mLogin", "connect", "web"),
		Q("mWorkspace", "connect", "web", ["workspaceId"])
	],
	ec2: [
		Q("what", "prepare", "app"),
		...Di,
		...ji,
		...Mi
	],
	agentcore: [
		Q("what", "prepare", "app"),
		...Di,
		...ji,
		Q("rB", "deploy", "terminal"),
		...Mi
	]
};
function Pi(e, t) {
	return e.filter((e) => e !== t && !e.classList.contains("ms-toasts"));
}
function Fi(e) {
	let t = [];
	for (let n of Ni[e]) t.includes(n.stage) || t.push(n.stage);
	return t;
}
function Ii(e, t = {}) {
	if (Ti(e)) {
		let e = ai;
		return {
			profile: e.profile,
			region: e.region,
			account: "",
			deploymentName: e.deploymentName,
			adminEmail: e.adminEmail,
			instanceType: e.instanceType,
			domainName: "",
			certificateArn: "",
			allowedCidrs: "",
			noWafOk: "",
			smtpHost: "",
			smtpPort: e.smtpPort,
			smtpUsername: "",
			smtpFromEmail: "",
			smtpPasswordSecretArn: "",
			instanceId: "",
			workspaceId: ""
		};
	}
	let n = qr;
	return {
		profile: n.awsProfile,
		region: n.region || "us-west-2",
		account: n.expectedAccount,
		ownerTag: n.ownerTag,
		deploymentName: n.deploymentName,
		purpose: n.purpose,
		multicaServerUrl: t.multicaUrl ?? n.multicaServerUrl,
		workspaceId: t.workspaceId ?? n.workspaceId,
		sharedWith: n.sharedWith,
		modelId: n.modelId,
		foundationModelId: n.foundationModelId,
		vpcId: n.vpcId,
		subnetId: n.subnetId,
		vpcDnsCidr: n.vpcDnsCidr,
		entry: "https",
		apiSgId: n.apiSgId,
		apiPort: n.apiPort,
		instanceType: Xr[Ei(e)],
		patSecretArn: n.patSecretArn
	};
}
var $ = (e, t) => (e[t] ?? "").trim();
function Li(e, t) {
	let n = e === "public", r = (e) => n ? $(t, e) : "";
	return {
		deploymentName: $(t, "deploymentName"),
		adminEmail: $(t, "adminEmail"),
		exposure: e,
		region: $(t, "region"),
		profile: $(t, "profile"),
		instanceType: $(t, "instanceType"),
		domainName: r("domainName"),
		certificateArn: r("certificateArn"),
		allowedCidrs: r("allowedCidrs"),
		smtpHost: r("smtpHost"),
		smtpPort: $(t, "smtpPort") || ai.smtpPort,
		smtpUsername: r("smtpUsername"),
		smtpFromEmail: r("smtpFromEmail"),
		smtpPasswordSecretArn: r("smtpPasswordSecretArn")
	};
}
function Ri(e) {
	let t = $(e, "entry") === "alb";
	return {
		awsProfile: $(e, "profile"),
		region: $(e, "region"),
		expectedAccount: $(e, "account"),
		ownerTag: $(e, "ownerTag"),
		deploymentName: $(e, "deploymentName"),
		purpose: $(e, "purpose"),
		multicaServerUrl: $(e, "multicaServerUrl"),
		workspaceId: $(e, "workspaceId"),
		sharedWith: $(e, "sharedWith"),
		modelId: $(e, "modelId"),
		foundationModelId: $(e, "foundationModelId"),
		vpcId: $(e, "vpcId"),
		subnetId: $(e, "subnetId"),
		vpcDnsCidr: $(e, "vpcDnsCidr"),
		apiSgId: t ? $(e, "apiSgId") : "",
		apiPort: t ? $(e, "apiPort") : qr.apiPort,
		instanceType: $(e, "instanceType"),
		patSecretArn: $(e, "patSecretArn")
	};
}
var zi = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/, Bi = /^i-[0-9a-f]{8,17}$/, Vi = /^[0-9]{12}$/, Hi = {
	profile: "awsProfile",
	account: "expectedAccount"
};
function Ui(e, t, n) {
	let r = {};
	if (!t.fields) return r;
	let i;
	if (Ti(e)) {
		i = { ...pi(Li(e, n)) };
		let t = $(n, "account");
		t && !Vi.test(t) && (i.account = "account"), Bi.test($(n, "instanceId")) || (i.instanceId = $(n, "instanceId") ? "instanceId" : "missing"), zi.test($(n, "workspaceId")) || (i.workspaceId = $(n, "workspaceId") ? "uuid" : "missing"), e === "public" && !$(n, "allowedCidrs") && $(n, "noWafOk") !== "yes" && (i.noWafOk = "noWaf");
	} else {
		let e = $r(Ri(n));
		i = {};
		for (let [t, n] of Object.entries(e)) {
			let e = Object.keys(Hi).find((e) => Hi[e] === t) ?? t;
			i[e] = n;
		}
		$(n, "entry") === "alb" && !$(n, "apiSgId") && (i.apiSgId = "missing");
	}
	for (let e of t.fields) i[e] && (r[e] = i[e]);
	return r;
}
function Wi(e, t) {
	return e.fields?.includes("instanceType") && zr($(t, "instanceType")) ? { instanceType: "arm" } : {};
}
var Gi = "https://docs.aws.amazon.com/systems-manager/latest/userguide/session-manager-working-with-install-plugin.html", Ki = (e) => /^[a-z]{2}(-[a-z]+)+-[0-9]$/.test($(e, "region")), qi = (e) => `--profile ${$(e, "profile") || "<your-profile>"} --region ${$(e, "region") || "<region>"}`;
function Ji(e, t) {
	return Ti(e) ? {
		name: hi,
		content: JSON.stringify(mi(Li(e, t)), null, 2) + "\n"
	} : {
		name: Vr,
		content: ni(Ei(e), Ri(t))
	};
}
function Yi(e, t, n) {
	let r = {
		commands: [],
		links: []
	}, i = (e, t, n) => r.commands.push(n ? {
		key: e,
		command: t,
		dir: n
	} : {
		key: e,
		command: t
	});
	if (t === "c1") return r.links.push({
		key: "awsCli",
		url: "https://docs.aws.amazon.com/cli/latest/userguide/getting-started-install.html"
	}), e === "private" && r.links.push({
		key: "ssmPlugin",
		url: Gi
	}), i("versions", `aws --version && python3 --version && curl --version${e === "private" ? " && session-manager-plugin --version" : ""}`), r;
	if (t === "c2") return i("ssoLogin", `aws sso login --profile ${$(n, "profile") || "<your-profile>"}`), r;
	if (Ti(e)) {
		let a = Li(e, n), o = xi(a), s = Bi.test($(n, "instanceId")) ? $(n, "instanceId") : null, c = (e) => s ? e.replace("<instance-id>", s) : e;
		switch (t) {
			case "c3":
				i("whoami", o.whoami);
				break;
			case "mCert":
				Ki(n) && r.links.push({
					key: "acm",
					url: `https://${a.region}.console.aws.amazon.com/acm/home?region=${a.region}#/certificates/list`
				}), i("listCertificates", `aws acm list-certificates --certificate-statuses ISSUED ${qi(n)}`);
				break;
			case "mSmtp":
				Ki(n) && r.links.push({
					key: "secrets",
					url: `https://${a.region}.console.aws.amazon.com/secretsmanager/listsecrets?region=${a.region}`
				});
				break;
			case "mFiles":
				i("getFiles", o.getFiles);
				break;
			case "mParams":
				r.file = Ji(e, n);
				break;
			case "mDeploy":
				i("deploy", o.deploy, _i), Ki(n) && r.links.push({
					key: "createStack",
					url: Si(a.region)
				});
				break;
			case "mVerify":
				i("verify", o.verify, _i);
				break;
			case "mInstanceId":
				i("instanceId", o.instanceId);
				break;
			case "mForward":
				i("forwardWeb", c(o.forwardWeb)), i("forwardApi", c(o.forwardApi));
				break;
			case "mDnsPoint":
				i("dnsTarget", o.dnsTarget);
				break;
			case "mLogin": a.smtpHost || (e === "public" && (r.links.push({
				key: "ssmPlugin",
				url: Gi
			}), i("instanceId", o.instanceId)), i("loginCode", c(o.loginCode)), i("loginCodeOnHost", o.loginCodeOnHost));
		}
		return r;
	}
	let a = Ei(e), o = Ri(n), s = Object.fromEntries(ri(a, o).map((e) => [e.key, e.command])), c = Object.fromEntries(ii(o).map((e) => [e.key, e.url])), l = (e) => {
		c[e] && r.links.push({
			key: e,
			url: c[e]
		});
	};
	switch (t) {
		case "c3":
			i("whoami", s.whoami);
			break;
		case "rModel":
			l("models");
			break;
		case "rNetwork":
			l("subnets"), i("describeSubnets", `aws ec2 describe-subnets --filters Name=vpc-id,Values=${o.vpcId || "<vpc-id>"} --query "Subnets[].[SubnetId,CidrBlock,AvailabilityZone]" --output table ${qi(n)}`);
			break;
		case "rFiles":
			i("getFiles", s.getFiles), r.file = Ji(e, n);
			break;
		case "rCheck":
			i("check", s.check, Ur);
			break;
		case "rA":
			i("a", s.a, Ur), r.folded = [{
				key: "deploy",
				command: s.deploy,
				dir: Ur
			}], l("stacks");
			break;
		case "rB3":
			i("b3", s.b3, Ur), l("secrets"), o.patSecretArn && (r.file = Ji(e, n));
			break;
		case "rB":
			i("b", s.b, Ur);
			break;
		case "rC":
			i("c", s.c, Ur), l("stacks");
			break;
		case "rNet":
			i("net", s.net, Ur);
			break;
		case "rVerify": i("verify", s.verify, Ur);
	}
	return r;
}
function Xi(e, t) {
	return Ti(e) ? {
		key: "cleanup",
		command: xi(Li(e, t)).cleanup,
		dir: _i
	} : {
		key: "cleanup",
		command: ri(Ei(e), Ri(t)).find((e) => e.key === "cleanup").command,
		dir: Ur
	};
}
function Zi(e, t) {
	return Ti(e) ? {
		...Ci(Li(e, t)),
		workspaceId: $(t, "workspaceId")
	} : { device: Zr(Ei(e), Ri(t)) };
}
var Qi = "agent-space-multica.wizard.", $i = (e) => `${Qi}${e}`, ea = /* @__PURE__ */ new Set(/* @__PURE__ */ "profile.region.account.deploymentName.adminEmail.instanceType.domainName.certificateArn.allowedCidrs.noWafOk.smtpHost.smtpPort.smtpFromEmail.smtpPasswordSecretArn.instanceId.workspaceId.multicaServerUrl.sharedWith.purpose.ownerTag.modelId.foundationModelId.vpcId.subnetId.vpcDnsCidr.entry.apiSgId.apiPort.patSecretArn".split(".")), ta = 512;
function na(e, t) {
	let n = {};
	if (!e || typeof e != "object") return n;
	for (let [r, i] of Object.entries(e)) t.has(r) && typeof i == "string" && i.length <= ta && (n[r] = i);
	return n;
}
function ra(e, t) {
	let n = new Set(Ni[e].map((e) => e.id));
	return JSON.stringify({
		at: n.has(t.at) ? t.at : Ni[e][0].id,
		done: t.done.filter((e) => n.has(e)),
		values: na(t.values, ea)
	});
}
function ia(e, t) {
	if (!t) return null;
	try {
		let n = JSON.parse(t), r = new Set(Ni[e].map((e) => e.id));
		if (typeof n.at != "string" || !r.has(n.at)) return null;
		let i = Array.isArray(n.done) ? n.done.filter((e) => typeof e == "string" && r.has(e)) : [];
		return {
			at: n.at,
			done: i,
			values: na(n.values, ea)
		};
	} catch {
		return null;
	}
}
var aa = /* @__PURE__ */ new Set([
	"profile",
	"region",
	"account"
]);
function oa(e) {
	let t = {};
	for (let n of Oi) e.done[n] && wi.includes(e.done[n]) && (t[n] = e.done[n]);
	return JSON.stringify({
		done: t,
		values: na(e.values, aa)
	});
}
function sa(e) {
	let t = {
		done: {},
		values: {}
	};
	if (!e) return t;
	try {
		let t = JSON.parse(e), n = {};
		for (let e of Oi) {
			let r = t.done?.[e];
			typeof r == "string" && wi.includes(r) && (n[e] = r);
		}
		return {
			done: n,
			values: na(t.values, aa)
		};
	} catch {
		return t;
	}
}
function ca(e, t, n, r) {
	let i = Ni[e], a = t + 1;
	for (; a < i.length - 1 && i[a].common && r.done[i[a].id] && Object.keys(Ui(e, i[a], n)).length === 0;) a += 1;
	return Math.min(a, i.length);
}
// src/DeployWizard.tsx
var la = (e) => {
	try {
		return localStorage.getItem(e);
	} catch {
		return null;
	}
}, ua = (e, t) => {
	try {
		t === null ? localStorage.removeItem(e) : localStorage.setItem(e, t);
	} catch {}
};
function da(e) {
	let t = URL.createObjectURL(new Blob([e.content], { type: "application/json" })), n = document.createElement("a");
	n.href = t, n.download = e.name, n.click(), window.setTimeout(() => URL.revokeObjectURL(t), 1e3);
}
function fa({ item: e, label: t }) {
	let n = q();
	return /* @__PURE__ */ p("div", {
		className: "ms-dw__cmd",
		children: [/* @__PURE__ */ p("div", {
			className: "ms-dw__cmdhead",
			children: [/* @__PURE__ */ p("small", { children: [t, e.dir && /* @__PURE__ */ p(d, { children: [" · ", n.dw.runIn(e.dir)] })] }), /* @__PURE__ */ f(Z, { value: e.command })]
		}), /* @__PURE__ */ f("pre", { children: /* @__PURE__ */ f("code", { children: e.command }) })]
	});
}
function pa({ flow: e, seed: t, onClose: r, onFinish: s, onSwitch: c }) {
	let l = q(), u = l.dw, m = Ni[e], h = i(() => ia(e, la($i(e))), [e]), [g, _] = o(() => sa(la($i("common")))), [v, y] = o(() => ({
		...Ii(e, t),
		...g.values,
		...h?.values
	})), [b, x] = o(() => Math.max(0, m.findIndex((e) => e.id === h?.at))), [S, C] = o(() => new Set(h?.done ?? [])), [w, T] = o(h && h.at !== m[0].id ? "resume" : "step"), [E, D] = o(!1), O = a(null), k = a(null), A = a(null), j = a(null), M = m[Math.min(b, m.length - 1)];
	n(() => {
		ua($i(e), ra(e, {
			at: M.id,
			done: [...S],
			values: v
		}));
	}, [
		e,
		M.id,
		S,
		v
	]), n(() => {
		ua($i("common"), oa(g));
	}, [g]), n(() => {
		A.current?.focus({ preventScroll: !0 }), k.current?.querySelector(".ms-dw__main")?.scrollTo?.({ top: 0 });
	}, [b, w]), n(() => {
		let e = (e) => {
			e.key !== "Escape" || document.querySelector(".ms-dialog") || (e.preventDefault(), E ? (D(!1), j.current?.focus()) : r());
		};
		return window.addEventListener("keydown", e), () => window.removeEventListener("keydown", e);
	}, [r, E]), n(() => {
		let e = O.current, t = e?.parentElement ? Pi([...e.parentElement.children].filter((e) => e instanceof HTMLElement && !e.inert), e) : [];
		for (let e of t) e.inert = !0;
		return () => {
			for (let e of t) e.inert = !1;
		};
	}, []);
	let N = (e) => {
		if (e.key !== "Tab" || !k.current) return;
		let t = [...k.current.querySelectorAll("a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), summary, [tabindex=\"0\"]")].filter((e) => e.offsetParent !== null);
		if (!t.length) return;
		let n = t[0], r = t[t.length - 1];
		e.shiftKey && document.activeElement === n ? (e.preventDefault(), r.focus()) : !e.shiftKey && document.activeElement === r && (e.preventDefault(), n.focus());
	}, P = (e, t) => y((n) => ({
		...n,
		[e]: t
	})), F = Ui(e, M, v), I = Wi(M, v), ee = Object.keys(F).length > 0, L = Yi(e, M.id, v), R = !Ti(e), te = R && Qr.test((t?.multicaUrl ?? "").trim()), z = (t) => t.id === "rC" ? u.titles.rC(u.titles.machine[e]) : u.steps[t.id].title, ne = (t) => t.common && g.done[t.id] && g.done[t.id] !== e ? g.done[t.id] : null, re = (e) => S.has(e.id) || !!(e.common && g.done[e.id]), ie = (t) => {
		let n = R ? {
			deploymentName: "rDeploymentName",
			instanceType: e === "agentcore" ? "bridgeInstanceType" : "rInstanceType",
			region: "rRegion",
			account: "rAccount"
		} : {};
		return u.fields[n[t] ?? t];
	}, B = (t, n) => {
		C((e) => {
			let r = new Set(e);
			return n ? r.add(t) : r.delete(t), r;
		}), Oi.includes(t) && _((r) => {
			let i = {
				done: { ...r.done },
				values: {
					profile: v.profile,
					region: v.region,
					account: v.account
				}
			};
			return n ? i.done[t] = e : delete i.done[t], i;
		});
	}, ae = (e) => {
		w === "step" && e === b && A.current?.focus({ preventScroll: !0 }), D(!1), T("step"), x(e);
	}, V = () => {
		M.fields && B(M.id, !0);
		let t = ca(e, b, v, g);
		t >= m.length ? (T("finish"), D(!1)) : ae(t);
	}, oe = () => {
		ua($i(e), null), y({
			...Ii(e, t),
			...g.values
		}), C(/* @__PURE__ */ new Set()), x(0), T("step");
	}, se = (e) => {
		let t = ie(e), n = `ms-dw-${e}`, r = F[e], i = r && r !== "missing" && (v[e] ?? "") !== "" ? u.problems[r] ?? r : null;
		if (e === "noWafOk") return (v.allowedCidrs ?? "").trim() ? null : /* @__PURE__ */ f("div", {
			className: "ms-callout ms-callout--warn",
			children: /* @__PURE__ */ p("label", {
				className: "ms-dw__check",
				children: [/* @__PURE__ */ f("input", {
					type: "checkbox",
					checked: v.noWafOk === "yes",
					onChange: (e) => P("noWafOk", e.target.checked ? "yes" : "")
				}), /* @__PURE__ */ f("span", { children: u.noWafAccept })]
			})
		}, e);
		if (e === "entry") return /* @__PURE__ */ f("div", {
			className: "ms-choice",
			role: "radiogroup",
			"aria-label": t.label,
			children: ["https", "alb"].map((e) => /* @__PURE__ */ p("label", {
				"data-checked": v.entry === e,
				children: [/* @__PURE__ */ f("input", {
					type: "radio",
					name: "ms-dw-entry",
					checked: v.entry === e,
					onChange: () => P("entry", e)
				}), /* @__PURE__ */ p("span", { children: [/* @__PURE__ */ f("strong", { children: e === "https" ? u.entryHttps : u.entryAlb }), /* @__PURE__ */ f("small", { children: e === "https" ? t.help : u.fields.apiSgId.help })] })]
			}, e))
		}, e);
		if ((e === "apiSgId" || e === "apiPort") && v.entry !== "alb") return null;
		let a = I[e] === "arm" ? u.armWarning : null;
		return /* @__PURE__ */ p("label", {
			htmlFor: n,
			children: [
				/* @__PURE__ */ f("span", { children: t.label }),
				e === "smtpPort" ? /* @__PURE__ */ f("select", {
					id: n,
					value: v.smtpPort ?? "",
					onChange: (t) => P(e, t.target.value),
					children: si.map((e) => /* @__PURE__ */ f("option", { children: e }, e))
				}) : /* @__PURE__ */ f("input", {
					id: n,
					value: v[e] ?? "",
					onChange: (t) => P(e, t.target.value),
					spellCheck: !1,
					autoComplete: "off",
					"aria-invalid": !!i || void 0,
					"aria-describedby": `${n}-help`
				}),
				/* @__PURE__ */ f("small", {
					id: `${n}-help`,
					"data-warn": !!(i || a) || void 0,
					children: i ?? a ?? t.help
				})
			]
		}, e);
	}, ce = (e) => u.stages[e] ?? e, le = Fi(e), H = w === "finish", ue = /* @__PURE__ */ f("div", {
		className: "ms-dw__bar",
		"aria-hidden": "true",
		children: le.map((e) => {
			let t = m.map((e, t) => ({
				step: e,
				index: t
			})).filter(({ step: t }) => t.stage === e), n = H ? t.length : t.filter(({ index: e }) => e < b).length, r = t.length ? n / t.length : +!!H, i = !H && w === "step" && M.stage === e;
			return /* @__PURE__ */ p("span", {
				className: "ms-dw__seg",
				"data-current": i || void 0,
				children: [/* @__PURE__ */ f("span", {
					className: "ms-dw__fill",
					style: { width: `${Math.round(r * 100)}%` }
				}), /* @__PURE__ */ f("small", { children: ce(e) })]
			}, e);
		})
	}), de = (e) => /* @__PURE__ */ p("details", {
		className: "ms-more ms-dw__errors",
		children: [/* @__PURE__ */ f("summary", { children: u.blocks.errors }), /* @__PURE__ */ p("ul", { children: [e.map((e) => /* @__PURE__ */ f("li", { children: e }, e)), /* @__PURE__ */ f("li", { children: u.stillStuck })] })]
	}), fe = () => {
		let t = u.steps[M.id], n = ne(M);
		return /* @__PURE__ */ p(d, { children: [
			n && /* @__PURE__ */ p("p", {
				className: "ms-callout",
				role: "status",
				children: ["✓ ", u.doneElsewhere(u.flows[n].title)]
			}),
			/* @__PURE__ */ p("section", {
				className: "ms-dw__block",
				children: [
					/* @__PURE__ */ f("h4", { children: u.blocks.what }),
					/* @__PURE__ */ f("p", { children: t.what }),
					M.id === "what" && /* @__PURE__ */ f("ul", {
						className: "ms-dw__list",
						children: u.creates[e].map((e) => /* @__PURE__ */ f("li", { children: e }, e))
					}),
					M.id === "what" && e === "private" && /* @__PURE__ */ f("p", {
						className: "ms-callout ms-callout--warn",
						children: u.privateLimit
					}),
					M.id === "what" && e === "agentcore" && /* @__PURE__ */ p(d, { children: [/* @__PURE__ */ f("p", {
						className: "ms-callout",
						children: l.flowA.agentcoreSoon
					}), /* @__PURE__ */ f("p", {
						className: "ms-callout ms-callout--warn",
						children: u.agentcoreUnsupported
					})] }),
					M.id === "what" && te && /* @__PURE__ */ p("div", {
						className: "ms-callout ms-callout--warn",
						children: [/* @__PURE__ */ f("p", { children: u.loopbackNote }), c && /* @__PURE__ */ f("div", {
							className: "ms-actions",
							children: /* @__PURE__ */ p("button", {
								type: "button",
								className: "ms-button",
								onClick: () => c("public"),
								children: [u.publicFirst, " →"]
							})
						})]
					}),
					M.id === "mLogin" && /* @__PURE__ */ p("p", {
						className: "ms-dw__fact",
						children: [
							/* @__PURE__ */ f("span", { children: u.webLabel }),
							" ",
							/* @__PURE__ */ f("code", { children: e === "public" ? `https://${(v.domainName ?? "").trim() || "multica.example.com"}` : "http://127.0.0.1:3000" })
						]
					}),
					M.id === "rNames" && /* @__PURE__ */ p("p", {
						className: "ms-dw__fact",
						children: [
							/* @__PURE__ */ f("span", { children: l.flowA.fields.name }),
							" ",
							/* @__PURE__ */ f("code", { children: Zi(e, v).device })
						]
					})
				]
			}),
			M.fields && /* @__PURE__ */ p("section", {
				className: "ms-dw__block",
				children: [/* @__PURE__ */ f("h4", { children: u.blocks.fill }), /* @__PURE__ */ f("div", {
					className: "ms-form ms-dw__form",
					children: M.fields.map(se)
				})]
			}),
			(L.commands.length > 0 || L.links.length > 0) && /* @__PURE__ */ p("section", {
				className: "ms-dw__block",
				children: [
					/* @__PURE__ */ f("h4", { children: L.commands.length ? u.blocks.run : u.blocks.open }),
					L.commands.map((e) => /* @__PURE__ */ f(fa, {
						item: e,
						label: u.cmd[e.key] ?? e.key
					}, e.key)),
					L.links.length > 0 && /* @__PURE__ */ f("div", {
						className: "ms-actions",
						children: L.links.map((e) => /* @__PURE__ */ f("a", {
							className: "ms-button",
							href: e.url,
							target: "_blank",
							rel: "noopener noreferrer",
							children: u.links[e.key] ?? e.key
						}, e.key))
					}),
					L.folded && /* @__PURE__ */ p("details", {
						className: "ms-more",
						children: [/* @__PURE__ */ f("summary", { children: u.cmd.deployAll }), L.folded.map((e) => /* @__PURE__ */ f(fa, {
							item: e,
							label: u.cmd[e.key] ?? e.key
						}, e.key))]
					})
				]
			}),
			L.file && /* @__PURE__ */ p("section", {
				className: "ms-dw__block",
				children: [
					/* @__PURE__ */ p("h4", { children: [
						u.blocks.file,
						": ",
						L.file.name
					] }),
					/* @__PURE__ */ f("pre", {
						className: "ms-dw__file",
						"aria-label": L.file.name,
						children: /* @__PURE__ */ f("code", { children: L.file.content })
					}),
					/* @__PURE__ */ p("div", {
						className: "ms-actions",
						children: [/* @__PURE__ */ p("button", {
							type: "button",
							className: "ms-button",
							onClick: () => da(L.file),
							children: [
								u.download,
								" ",
								L.file.name
							]
						}), /* @__PURE__ */ f(Z, {
							value: L.file.content,
							label: u.copyFile
						})]
					})
				]
			}),
			/* @__PURE__ */ p("section", {
				className: "ms-dw__block",
				children: [/* @__PURE__ */ f("h4", { children: u.blocks.check }), /* @__PURE__ */ f("p", { children: t.check })]
			}),
			de([...t.errors, ...t.errorsByFlow?.[e] ?? []])
		] });
	}, pe = () => {
		let t = [];
		for (let n of m) {
			let r = Yi(e, n.id, v);
			t.push(...r.commands, ...r.folded ?? []);
		}
		return t.push(Xi(e, v)), t.filter((e, n) => t.findIndex((t) => t.command === e.command) === n);
	}, U = Zi(e, v), me = () => {
		if (w === "resume") return /* @__PURE__ */ p("section", {
			className: "ms-dw__screen",
			children: [
				/* @__PURE__ */ f("h3", {
					ref: A,
					tabIndex: -1,
					className: "ms-dw__title",
					children: u.resumeTitle(b + 1, z(M))
				}),
				/* @__PURE__ */ p("div", {
					className: "ms-actions",
					children: [/* @__PURE__ */ f("button", {
						type: "button",
						className: "ms-button ms-button--primary",
						onClick: () => T("step"),
						children: u.resume
					}), /* @__PURE__ */ f("button", {
						type: "button",
						className: "ms-button",
						onClick: oe,
						children: u.restart
					})]
				}),
				/* @__PURE__ */ f("p", {
					className: "ms-muted",
					children: u.restartNote
				}),
				/* @__PURE__ */ f("p", {
					className: "ms-muted",
					children: u.savedNote
				})
			]
		});
		if (w === "cleanup") return /* @__PURE__ */ p("section", {
			className: "ms-dw__screen",
			children: [
				/* @__PURE__ */ f("h3", {
					ref: A,
					tabIndex: -1,
					className: "ms-dw__title",
					children: u.cleanupTitle
				}),
				/* @__PURE__ */ f("p", { children: R ? u.cleanupWhat.runtime : u.cleanupWhat.multica }),
				/* @__PURE__ */ f(fa, {
					item: Xi(e, v),
					label: u.cmd.cleanup
				}),
				/* @__PURE__ */ f("div", {
					className: "ms-actions",
					children: /* @__PURE__ */ p("button", {
						type: "button",
						className: "ms-button",
						onClick: () => T("step"),
						children: ["← ", z(M)]
					})
				})
			]
		});
		if (w === "finish") {
			let t = e === "public";
			return /* @__PURE__ */ p("section", {
				className: "ms-dw__screen",
				children: [
					/* @__PURE__ */ f("h3", {
						ref: A,
						tabIndex: -1,
						className: "ms-dw__title",
						children: u.finishTitle
					}),
					"device" in U ? /* @__PURE__ */ p(d, { children: [
						/* @__PURE__ */ f("p", { children: u.finishRuntime(U.device) }),
						e === "agentcore" && /* @__PURE__ */ f("p", {
							className: "ms-callout ms-callout--warn",
							children: u.agentcoreUnsupported
						}),
						/* @__PURE__ */ f("div", {
							className: "ms-actions",
							children: /* @__PURE__ */ f("button", {
								type: "button",
								className: "ms-button ms-button--primary",
								onClick: () => s(U),
								children: u.backToAgents
							})
						})
					] }) : /* @__PURE__ */ p(d, { children: [
						/* @__PURE__ */ f("p", { children: u.finishMultica }),
						/* @__PURE__ */ p("dl", {
							className: "ms-facts",
							children: [
								/* @__PURE__ */ p("div", {
									className: "ms-fact",
									children: [/* @__PURE__ */ f("dt", { children: u.urlLabel }), /* @__PURE__ */ f("dd", { children: /* @__PURE__ */ f("code", { children: U.multicaUrl }) })]
								}),
								/* @__PURE__ */ p("div", {
									className: "ms-fact",
									children: [/* @__PURE__ */ f("dt", { children: u.webLabel }), /* @__PURE__ */ f("dd", { children: /* @__PURE__ */ f("code", { children: U.webUrl }) })]
								}),
								/* @__PURE__ */ p("div", {
									className: "ms-fact",
									children: [/* @__PURE__ */ f("dt", { children: u.workspaceLabel }), /* @__PURE__ */ f("dd", { children: /* @__PURE__ */ f("code", { children: U.workspaceId || "—" }) })]
								})
							]
						}),
						/* @__PURE__ */ f("div", {
							className: "ms-actions",
							children: /* @__PURE__ */ f("button", {
								type: "button",
								className: "ms-button ms-button--primary",
								onClick: () => s(U),
								children: u.fill
							})
						}),
						/* @__PURE__ */ p("details", {
							className: "ms-more",
							children: [/* @__PURE__ */ f("summary", { children: u.launchChecklist.title }), /* @__PURE__ */ f("ul", {
								className: "ms-dw__list",
								children: [...u.launchChecklist.common, ...t ? u.launchChecklist.public : []].map((e) => /* @__PURE__ */ f("li", { children: e }, e))
							})]
						}),
						/* @__PURE__ */ p("details", {
							className: "ms-more",
							children: [/* @__PURE__ */ f("summary", { children: u.securityChecklist.title }), /* @__PURE__ */ f("ul", {
								className: "ms-dw__list",
								children: [...u.securityChecklist.common, ...t ? u.securityChecklist.public : []].map((e) => /* @__PURE__ */ f("li", { children: e }, e))
							})]
						})
					] }),
					/* @__PURE__ */ p("details", {
						className: "ms-more",
						children: [/* @__PURE__ */ f("summary", { children: u.allCommands }), pe().map((e) => /* @__PURE__ */ f(fa, {
							item: e,
							label: u.cmd[e.key] ?? e.key
						}, e.command))]
					}),
					/* @__PURE__ */ p("details", {
						className: "ms-more",
						children: [
							/* @__PURE__ */ f("summary", { children: u.cleanupTitle }),
							/* @__PURE__ */ f("p", {
								className: "ms-muted",
								children: R ? u.cleanupWhat.runtime : u.cleanupWhat.multica
							}),
							/* @__PURE__ */ f(fa, {
								item: Xi(e, v),
								label: u.cmd.cleanup
							})
						]
					})
				]
			});
		}
		return /* @__PURE__ */ p("section", {
			className: "ms-dw__screen",
			"aria-labelledby": "ms-dw-step-title",
			children: [
				/* @__PURE__ */ f("p", {
					className: "ms-dw__where",
					children: /* @__PURE__ */ f("span", {
						className: "ms-badge",
						children: u.where[M.where]
					})
				}),
				/* @__PURE__ */ f("h3", {
					id: "ms-dw-step-title",
					ref: A,
					tabIndex: -1,
					className: "ms-dw__title",
					children: z(M)
				}),
				fe()
			]
		});
	}, W = Object.keys(F).map((e) => ie(e).label), G = H ? u.finishTitle : w === "cleanup" ? u.cleanupItem : u.stepOf(b + 1, m.length, ce(M.stage));
	return /* @__PURE__ */ f("div", {
		ref: O,
		className: "ms-dw",
		role: "presentation",
		children: /* @__PURE__ */ p("div", {
			ref: k,
			className: "ms-dw__box",
			role: "dialog",
			"aria-modal": "true",
			"aria-labelledby": "ms-dw-title",
			"aria-describedby": "ms-dw-counter",
			onKeyDown: N,
			children: [
				/* @__PURE__ */ p("header", {
					className: "ms-dw__head",
					children: [
						/* @__PURE__ */ p("div", {
							className: "ms-dw__headline",
							children: [/* @__PURE__ */ f("h2", {
								id: "ms-dw-title",
								children: u.flows[e].title
							}), /* @__PURE__ */ f("p", {
								id: "ms-dw-counter",
								className: "ms-dw__counter",
								"aria-live": "polite",
								children: G
							})]
						}),
						/* @__PURE__ */ f("button", {
							type: "button",
							className: "ms-button ms-button--small",
							"aria-expanded": E,
							"aria-controls": "ms-dw-panel",
							ref: j,
							onClick: () => D(!E),
							children: u.allSteps
						}),
						/* @__PURE__ */ f("button", {
							type: "button",
							className: "ms-icon-button",
							onClick: r,
							"aria-label": u.close,
							children: /* @__PURE__ */ f(pn, {})
						})
					]
				}),
				/* @__PURE__ */ f("div", {
					className: "ms-dw__progress",
					role: "progressbar",
					"aria-valuemin": 1,
					"aria-valuemax": m.length,
					"aria-valuenow": H ? m.length : b + 1,
					"aria-valuetext": G,
					children: ue
				}),
				/* @__PURE__ */ p("div", {
					className: "ms-dw__layout",
					children: [/* @__PURE__ */ f("main", {
						className: "ms-dw__main",
						children: me()
					}), E && /* @__PURE__ */ p("nav", {
						id: "ms-dw-panel",
						className: "ms-dw__panel",
						"aria-label": u.allStepsTitle,
						children: [
							/* @__PURE__ */ f("p", {
								className: "ms-result__label",
								children: u.allStepsTitle
							}),
							/* @__PURE__ */ f("ol", { children: m.map((e, t) => /* @__PURE__ */ f("li", { children: /* @__PURE__ */ p("button", {
								type: "button",
								className: "ms-dw__jump",
								"data-state": w === "step" && t === b ? "now" : re(e) ? "done" : "later",
								"aria-current": w === "step" && t === b ? "step" : void 0,
								onClick: () => ae(t),
								children: [
									/* @__PURE__ */ f("span", {
										className: "ms-dw__n",
										"aria-hidden": "true",
										children: re(e) ? "✓" : t + 1
									}),
									/* @__PURE__ */ f("span", { children: z(e) }),
									/* @__PURE__ */ f("span", {
										className: "ms-sr",
										children: re(e) ? ` (${u.markDone})` : ""
									})
								]
							}) }, e.id)) }),
							/* @__PURE__ */ f("button", {
								type: "button",
								className: "ms-dw__jump ms-dw__jump--cleanup",
								onClick: () => {
									D(!1), T("cleanup");
								},
								children: u.cleanupItem
							})
						]
					})]
				}),
				w === "step" && /* @__PURE__ */ p("footer", {
					className: "ms-dw__foot",
					children: [
						/* @__PURE__ */ f("button", {
							type: "button",
							className: "ms-button",
							disabled: b === 0,
							onClick: () => ae(b - 1),
							children: u.back
						}),
						M.fields ? /* @__PURE__ */ f("span", {
							className: "ms-dw__why",
							role: "status",
							children: ee ? u.fixFirst(W) : ""
						}) : /* @__PURE__ */ p("label", {
							className: "ms-dw__check",
							children: [/* @__PURE__ */ f("input", {
								type: "checkbox",
								checked: S.has(M.id) || !!(M.common && g.done[M.id]),
								onChange: (e) => B(M.id, e.target.checked)
							}), /* @__PURE__ */ f("span", { children: u.markDone })]
						}),
						/* @__PURE__ */ p("button", {
							type: "button",
							className: "ms-button ms-button--primary",
							disabled: ee,
							onClick: V,
							children: [b === m.length - 1 ? u.finish : u.next, " →"]
						})
					]
				})
			]
		})
	});
}
// src/Launch.tsx
var ma = (e, t) => {
	let { device: n, executor: r } = zt(t ?? null);
	return n ? e.launch.runsOn(n, r) : e.flow.envUnknown;
}, ha = () => `page-${globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`}`;
function ga({ board: e, initialAgentId: t, from: n, onSetup: r, onDone: i }) {
	let a = l(), s = q(), [c, u] = o(""), [d, m] = o(n ? s.launch.againTitle(n.title).slice(0, 200) : ""), [h, g] = o(n?.description ?? ""), [_, v] = o(t ?? ""), [y, b] = o(""), [x, S] = o(!1), [C, w] = o([]), [T, E] = o(ha), D = e.agents.find((e) => e.id === _), O = {
		mine: s.launch.mine,
		shared: s.launch.shared,
		unsorted: s.agents.unsorted
	}, k = ue(e.agents).map((e) => ({
		key: e.key,
		label: O[e.key],
		agents: [...e.online, ...e.offline]
	})).filter((e) => e.agents.length), A = async (e) => {
		e.preventDefault(), S(!0), b("");
		try {
			let e = vn(C), t = await a.post(`${Y}/launch`, {
				idempotency_key: T,
				local_step_id: c.trim(),
				title: d,
				description: h,
				agent_id: _,
				user_confirmed: !0,
				...e.length ? { stage_ids: e } : {}
			});
			t.state === "failed" ? (b(s.friendly(t.error)), E(ha())) : i(t.duplicate ? s.launch.duplicate(d) : s.launch.launched(d), t.ref ?? null);
		} catch (e) {
			b(fn(s, e));
		} finally {
			S(!1);
		}
	}, j = Ke({
		title: d,
		description: h,
		agentId: _
	}), M = j.missing.map((e) => e === "title" ? s.launch.titleLabel : s.launch.agentLabel), N = yn(C), P = M.length > 0 || N;
	return /* @__PURE__ */ p("form", {
		onSubmit: A,
		className: "ms-form",
		children: [
			/* @__PURE__ */ p("label", { children: [
				s.launch.titleLabel,
				/* @__PURE__ */ f("input", {
					value: d,
					onChange: (e) => m(e.target.value),
					placeholder: s.launch.titlePlaceholder,
					required: !0,
					maxLength: 200
				}),
				/* @__PURE__ */ f("small", { children: s.launch.titleHint })
			] }),
			/* @__PURE__ */ p("label", { children: [
				s.launch.descriptionLabel,
				/* @__PURE__ */ f("textarea", {
					value: h,
					onChange: (e) => g(e.target.value),
					maxLength: 8e3,
					rows: 4,
					placeholder: s.launch.descriptionPlaceholder
				}),
				/* @__PURE__ */ f("small", {
					"data-warn": /@\S/.test(h) || /@\S/.test(d),
					children: s.launch.descriptionHint
				})
			] }),
			/* @__PURE__ */ p("fieldset", {
				className: "ms-agents-pick",
				children: [
					/* @__PURE__ */ f("legend", { children: s.launch.agentLabel }),
					k.length === 0 && /* @__PURE__ */ p("div", {
						className: "ms-callout",
						children: [/* @__PURE__ */ f("p", { children: s.launch.noAgents }), r && /* @__PURE__ */ f("div", {
							className: "ms-actions",
							children: /* @__PURE__ */ f("button", {
								type: "button",
								className: "ms-button ms-button--primary ms-button--small",
								onClick: r,
								children: s.launch.noAgentsCta
							})
						})]
					}),
					k.map((e) => /* @__PURE__ */ p("div", {
						className: "ms-agents-pick__group",
						children: [/* @__PURE__ */ f("p", {
							className: "ms-result__label",
							children: e.label
						}), e.agents.map((e) => /* @__PURE__ */ p("label", {
							className: "ms-agent-option",
							"data-checked": _ === e.id,
							"data-tone": wn(e) ? "ok" : "off",
							children: [
								/* @__PURE__ */ f("input", {
									type: "radio",
									name: "agent",
									value: e.id,
									checked: _ === e.id,
									onChange: () => v(e.id),
									required: !0
								}),
								/* @__PURE__ */ f("span", {
									className: "ms-avatar",
									"aria-hidden": "true",
									children: Ge(e.name)
								}),
								/* @__PURE__ */ p("span", {
									className: "ms-agent-option__text",
									children: [
										/* @__PURE__ */ f("strong", { children: e.name || e.id.slice(0, 8) }),
										/* @__PURE__ */ f("small", { children: /* @__PURE__ */ f(En, { runtime: e.runtime }) }),
										Dn(s, e) && /* @__PURE__ */ f("small", {
											className: "ms-agent__why",
											children: Dn(s, e)
										})
									]
								}),
								/* @__PURE__ */ p("span", {
									className: "ms-status",
									"data-tone": wn(e) ? "ok" : "off",
									children: [/* @__PURE__ */ f("span", {
										className: "ms-dot",
										"aria-hidden": "true"
									}), wn(e) ? s.agents.online : e.runtime?.status === "offline" ? s.agents.offline : s.agents.statusUnknown]
								})
							]
						}, e.id))]
					}, e.key)),
					D && !wn(D) && /* @__PURE__ */ f("p", {
						className: "ms-callout ms-callout--warn",
						children: s.launch.offlineHint
					})
				]
			}),
			/* @__PURE__ */ f(Sn, {
				files: C,
				onChange: w,
				agentcore: D?.runtime?.kind === "agentcore"
			}),
			/* @__PURE__ */ p("label", { children: [
				s.launch.stepLabel,
				/* @__PURE__ */ f("input", {
					value: c,
					onChange: (e) => u(e.target.value),
					placeholder: s.launch.stepPlaceholder,
					maxLength: 200
				}),
				/* @__PURE__ */ f("small", { children: s.launch.stepHint })
			] }),
			/* @__PURE__ */ p("section", {
				className: "ms-preview-box",
				"aria-live": "polite",
				children: [/* @__PURE__ */ f("p", {
					className: "ms-result__label",
					children: s.launch.previewTitle
				}), /* @__PURE__ */ f("p", { children: D ? s.launch.preview(oe(e) || e.connection.workspace_id || "—", D.name || D.id.slice(0, 8), ma(s, D.runtime)) : s.launch.previewNoAgent })]
			}),
			/* @__PURE__ */ f("div", {
				className: "ms-actions",
				children: /* @__PURE__ */ f("button", {
					type: "submit",
					className: "ms-button ms-button--primary ms-button--large",
					disabled: x || P,
					"aria-describedby": P || j.emptyDescription ? "ms-launch-missing" : void 0,
					children: x ? s.launch.sending : s.launch.submit
				})
			}),
			(P || j.emptyDescription) && /* @__PURE__ */ f("p", {
				id: "ms-launch-missing",
				className: "ms-muted ms-launch__missing",
				children: M.length > 0 ? s.launch.missing(M) : N ? s.attachments.busy : s.launch.descriptionEmpty
			}),
			y && /* @__PURE__ */ f("p", {
				className: "ms-callout ms-callout--fail",
				role: "alert",
				children: y
			})
		]
	});
}
// src/Wizards.tsx
function _a({ steps: e, at: t, label: n }) {
	return /* @__PURE__ */ f("ol", {
		className: "ms-stepper",
		"aria-label": n,
		children: e.map((e, n) => {
			let r = n < t ? "done" : n === t ? "now" : "later";
			return /* @__PURE__ */ p("li", {
				"data-state": r,
				"aria-current": r === "now" ? "step" : void 0,
				children: [/* @__PURE__ */ f("span", {
					className: "ms-stepper__n",
					"aria-hidden": "true",
					children: r === "done" ? "✓" : n + 1
				}), /* @__PURE__ */ f("span", { children: e.label })]
			}, e.key);
		})
	});
}
function va({ id: e, title: t, hint: n, meta: r, needsYou: i }) {
	let a = q();
	return /* @__PURE__ */ p(d, { children: [
		/* @__PURE__ */ f("h3", {
			id: e,
			className: "ms-card__title",
			children: t
		}),
		n && /* @__PURE__ */ f("p", {
			className: "ms-muted",
			children: n
		}),
		/* @__PURE__ */ p("dl", {
			className: "ms-who",
			"data-needs": i || void 0,
			children: [/* @__PURE__ */ p("div", { children: [/* @__PURE__ */ f("dt", { children: a.wiz.who }), /* @__PURE__ */ f("dd", { children: r.who })] }), /* @__PURE__ */ p("div", { children: [/* @__PURE__ */ f("dt", { children: a.wiz.confirm }), /* @__PURE__ */ f("dd", { children: r.confirm })] })]
		})
	] });
}
function ya({ runtime: e, group: t, checked: n, isNew: r, onPick: i }) {
	let a = q(), o = e.status === "online";
	return /* @__PURE__ */ p("label", {
		className: "ms-agent-option",
		"data-checked": n,
		"aria-disabled": !o,
		children: [
			/* @__PURE__ */ f("input", {
				type: "radio",
				name: t,
				checked: n,
				disabled: !o,
				onChange: i
			}),
			/* @__PURE__ */ f("span", {
				className: "ms-kind",
				"data-kind": e.kind,
				"aria-hidden": "true",
				children: a.agents.kindIcons[e.kind] ?? "?"
			}),
			/* @__PURE__ */ p("span", {
				className: "ms-agent-option__text",
				children: [/* @__PURE__ */ p("strong", { children: [Bt(e), r && /* @__PURE__ */ f("span", {
					className: "ms-badge",
					"data-tone": "ok",
					children: a.wiz.newBadge
				})] }), /* @__PURE__ */ f("small", { children: [Tn(a, e.kind), e.device_name].filter(Boolean).join(" · ") })]
			}),
			/* @__PURE__ */ p("span", {
				className: "ms-status",
				"data-tone": o ? "ok" : "off",
				children: [/* @__PURE__ */ f("span", {
					className: "ms-dot",
					"aria-hidden": "true"
				}), o ? a.wiz.found : e.last_seen_at ? a.wiz.offlineSeen(a.ago(e.last_seen_at)) : a.wiz.offline]
			})
		]
	});
}
var ba = 10;
function xa({ board: e, busy: t, deployDone: r, onSync: i, onConnect: s, onBuild: c, onDone: l, onDeploy: u }) {
	let m = q(), [h, g] = o(null), [_, v] = o(0), [y, b] = o(null), [x, S] = o(null), [C, w] = o(null), T = a(new Set(e.runtimes.map((e) => e.id))), E = me(h), D = E[_], O = h ? U[h] : "", k = h ? De(e, O, T.current) : [], A = k.find((e) => e.online && e.runtime.id === x) ?? k.find((e) => e.online && e.isNew) ?? k.find((e) => e.online), j = e.aws_layer, M = (e) => b((t) => t && {
		...t,
		...e
	}), N = (t) => {
		g(t), S(null), w(null), v(1), b({
			name: Se(e, U[t]),
			model: "jp.anthropic.claude-sonnet-4-6",
			auth: G[U[t]][0],
			secretArn: ""
		});
	};
	n(() => {
		D === "a7" && C === null && w(Date.now());
	}, [D, C]), n(() => {
		r && D === "now" && v(E.indexOf("a7"));
	}, [r]);
	let P = be(e, O), F = y ? Ce(y.name, P) : "empty", I = F === "empty" || F === "reserved", ee = !!y && (h === "device" || y.model.trim() !== "") && (y.auth !== "key" || ye(y.secretArn)), L = C ? Math.floor((Date.now() - C) / 6e4) : 0, R = e.capacity?.[O] ?? {
		online: Ee(e, O),
		total: e.runtimes.filter((e) => e.kind === O).length
	}, te = `${j?.alternatives?.find((e) => e.kind === "personal_device")?.command || "multica daemon start"} --device-name ${y?.name.trim() || "device-me"}`, z = (e, t) => /* @__PURE__ */ f(va, {
		id: "ms-wiz-a",
		title: e,
		hint: t,
		meta: m.flowA.meta[D],
		needsYou: ve.has(D)
	}), ne = (e = !1) => /* @__PURE__ */ f("button", {
		type: "button",
		className: "ms-button ms-button--primary",
		disabled: e,
		onClick: () => v(_ + 1),
		children: m.wiz.next
	}), re = y && /* @__PURE__ */ p("label", { children: [
		m.flowA.fields.name,
		/* @__PURE__ */ f("input", {
			value: y.name,
			onChange: (e) => M({ name: e.target.value }),
			spellCheck: !1,
			autoComplete: "off",
			"aria-invalid": I || void 0
		}),
		/* @__PURE__ */ f("small", {
			"data-warn": !!F,
			children: F === "prefix" ? m.flowA.nameProblem.prefix(P) : F ? m.flowA.nameProblem[F] : m.flowA.fields.nameHelp(P)
		})
	] });
	return Nn(e) ? /* @__PURE__ */ f("div", {
		className: "ms-wizard",
		children: /* @__PURE__ */ f(Mn, { onConnect: s })
	}) : /* @__PURE__ */ p("div", {
		className: "ms-wizard",
		children: [
			/* @__PURE__ */ f(_a, {
				label: m.flowA.title,
				at: _,
				steps: E.map((e) => ({
					key: e,
					label: m.flowA.steps[e]
				}))
			}),
			_ > 0 && /* @__PURE__ */ p("button", {
				type: "button",
				className: "ms-link",
				onClick: () => v(_ - 1),
				children: ["← ", m.wiz.back]
			}),
			/* @__PURE__ */ p("section", {
				"aria-labelledby": "ms-wiz-a",
				children: [
					D === "a1" && /* @__PURE__ */ p(d, { children: [
						z(m.flowA.a1Title, m.flowA.a1Hint),
						/* @__PURE__ */ f("div", {
							className: "ms-paths ms-paths--stack",
							children: [
								"runner",
								"device",
								"agentcore"
							].map((t) => {
								let n = m.flowA.kinds[t], r = Ee(e, U[t]);
								return /* @__PURE__ */ p("button", {
									type: "button",
									className: "ms-path ms-path--choice",
									"aria-pressed": h === t,
									onClick: (e) => {
										N(t), t !== "device" && u(t === "agentcore" ? "agentcore" : "ec2", e.currentTarget);
									},
									children: [
										/* @__PURE__ */ f("span", {
											className: "ms-kind",
											"data-kind": U[t],
											"aria-hidden": "true",
											children: m.agents.kindIcons[U[t]]
										}),
										/* @__PURE__ */ p("span", { children: [
											/* @__PURE__ */ p("strong", { children: [n.title, t === "agentcore" && /* @__PURE__ */ f("span", {
												className: "ms-badge",
												children: m.wiz.pilot
											})] }),
											/* @__PURE__ */ f("small", { children: n.body }),
											/* @__PURE__ */ p("small", {
												className: "ms-path__facts",
												children: [
													/* @__PURE__ */ f("b", { children: m.flowA.costLabel }),
													" ",
													n.cost
												]
											}),
											/* @__PURE__ */ p("small", {
												className: "ms-path__facts",
												children: [
													/* @__PURE__ */ f("b", { children: m.flowA.timeLabel }),
													" ",
													n.time
												]
											})
										] }),
										/* @__PURE__ */ p("span", {
											className: "ms-status",
											"data-tone": r ? "ok" : "off",
											children: [/* @__PURE__ */ f("span", {
												className: "ms-dot",
												"aria-hidden": "true"
											}), m.wiz.online(r)]
										})
									]
								}, t);
							})
						}),
						/* @__PURE__ */ f(Cr, {
							board: e,
							from: "runtime"
						})
					] }),
					D === "now" && h && h !== "device" && y && /* @__PURE__ */ p(d, { children: [
						/* @__PURE__ */ f(va, {
							id: "ms-wiz-a",
							title: m.dw.flows[h === "agentcore" ? "agentcore" : "ec2"].title,
							hint: m.flowA.cloud.hint,
							meta: m.flowA.meta.now,
							needsYou: !1
						}),
						h === "agentcore" && /* @__PURE__ */ f("p", {
							className: "ms-callout",
							children: m.flowA.agentcoreSoon
						}),
						/* @__PURE__ */ f("p", {
							className: "ms-muted",
							children: m.flowA.existing(R.online, R.total)
						}),
						/* @__PURE__ */ p("div", {
							className: "ms-actions",
							children: [
								/* @__PURE__ */ f("button", {
									type: "button",
									className: "ms-button ms-button--primary",
									onClick: (e) => u(h === "agentcore" ? "agentcore" : "ec2", e.currentTarget),
									children: m.flowA.cloud.open
								}),
								/* @__PURE__ */ f("button", {
									type: "button",
									className: "ms-button",
									onClick: () => v(_ + 1),
									children: m.flowA.cloud.go
								}),
								/* @__PURE__ */ f("button", {
									type: "button",
									className: "ms-button",
									onClick: () => N("device"),
									children: m.flowA.useDevice
								})
							]
						}),
						/* @__PURE__ */ f("small", {
							className: "ms-muted",
							children: m.flowA.cloud.resumeHint
						}),
						/* @__PURE__ */ f(vr, {
							board: e,
							flows: [h === "agentcore" ? "agentcore" : "ec2"]
						})
					] }),
					D === "a3b" && h && y && /* @__PURE__ */ p(d, { children: [
						z(m.flowA.a3b.title, m.flowA.a3b.hint),
						/* @__PURE__ */ p("dl", {
							className: "ms-facts",
							children: [
								/* @__PURE__ */ p("div", {
									className: "ms-fact",
									children: [/* @__PURE__ */ f("dt", { children: m.flowA.a3b.recommended }), /* @__PURE__ */ f("dd", { children: m.flowA.a3b.rows[O]?.recommended })]
								}),
								/* @__PURE__ */ p("div", {
									className: "ms-fact",
									children: [/* @__PURE__ */ f("dt", { children: m.flowA.a3b.other }), /* @__PURE__ */ f("dd", { children: m.flowA.a3b.rows[O]?.other })]
								}),
								/* @__PURE__ */ p("div", {
									className: "ms-fact",
									children: [/* @__PURE__ */ f("dt", { children: m.flowA.a3b.where }), /* @__PURE__ */ f("dd", { children: m.flowA.a3b.rows[O]?.where })]
								})
							]
						}),
						/* @__PURE__ */ p("p", {
							className: "ms-callout ms-callout--warn",
							id: "ms-wiz-preview",
							children: [
								/* @__PURE__ */ f("span", {
									className: "ms-badge",
									children: m.wiz.soon
								}),
								" ",
								m.wiz.previewOnly
							]
						}),
						/* @__PURE__ */ p("div", {
							className: "ms-form",
							"aria-describedby": "ms-wiz-preview",
							children: [
								h !== "device" && /* @__PURE__ */ p("label", { children: [
									m.flowA.fields.model,
									/* @__PURE__ */ f("input", {
										value: y.model,
										onChange: (e) => M({ model: e.target.value }),
										placeholder: "jp.anthropic.claude-sonnet-4-6",
										spellCheck: !1,
										autoComplete: "off",
										required: !0
									}),
									/* @__PURE__ */ f("small", { children: m.flowA.fields.modelHelp })
								] }),
								/* @__PURE__ */ f("p", {
									className: "ms-result__label",
									children: m.flowA.fields.auth
								}),
								/* @__PURE__ */ f("div", {
									className: "ms-choice",
									role: "radiogroup",
									"aria-label": m.flowA.fields.auth,
									children: (G[O] ?? []).map((e) => /* @__PURE__ */ p("label", {
										"data-checked": y.auth === e,
										children: [/* @__PURE__ */ f("input", {
											type: "radio",
											name: "capacity-auth",
											checked: y.auth === e,
											onChange: () => M({ auth: e })
										}), /* @__PURE__ */ p("span", { children: [/* @__PURE__ */ f("strong", { children: m.flowA.fields.auths[e].title }), /* @__PURE__ */ f("small", { children: m.flowA.fields.auths[e].body })] })]
									}, e))
								}),
								y.auth === "key" && /* @__PURE__ */ p("label", { children: [
									m.flowA.fields.secretArn,
									/* @__PURE__ */ f("input", {
										value: y.secretArn,
										onChange: (e) => M({ secretArn: e.target.value }),
										placeholder: "arn:aws:secretsmanager:…",
										spellCheck: !1,
										autoComplete: "off"
									}),
									/* @__PURE__ */ f("small", {
										"data-warn": !!y.secretArn && !ye(y.secretArn),
										children: y.secretArn && !ye(y.secretArn) ? m.flowA.secretProblem : m.flowA.fields.secretHelp
									})
								] })
							]
						}),
						h === "device" ? /* @__PURE__ */ f("p", {
							className: "ms-callout",
							children: m.flowA.a3b.deviceCheck
						}) : /* @__PURE__ */ f("p", {
							className: "ms-callout",
							children: m.flowA.a3b.noAws
						}),
						/* @__PURE__ */ f("p", {
							className: "ms-result__label",
							children: m.flowA.a3b.checksTitle
						}),
						e.runtimes.some((e) => e.kind === O) ? /* @__PURE__ */ p(d, { children: [/* @__PURE__ */ f("ul", {
							className: "ms-agent-list",
							children: e.runtimes.filter((e) => e.kind === O).map((e) => /* @__PURE__ */ p("li", { children: [/* @__PURE__ */ f("span", {
								className: "ms-kind",
								"data-kind": e.kind,
								"aria-hidden": "true"
							}), /* @__PURE__ */ p("span", { children: [/* @__PURE__ */ f("strong", { children: Bt(e) }), /* @__PURE__ */ f(On, { runtime: e })] })] }, e.id))
						}), /* @__PURE__ */ f(kn, { runtimes: e.runtimes.filter((e) => e.kind === O) })] }) : /* @__PURE__ */ f("p", {
							className: "ms-muted",
							children: m.flowA.a3b.checksNone
						}),
						/* @__PURE__ */ f("div", {
							className: "ms-actions",
							children: ne(!ee)
						})
					] }),
					D === "device" && y && /* @__PURE__ */ p(d, { children: [
						z(m.flowA.deviceTitle, m.flowA.deviceHint),
						/* @__PURE__ */ f("div", {
							className: "ms-form",
							children: re
						}),
						/* @__PURE__ */ f("ol", {
							className: "ms-how",
							children: m.flowA.deviceSteps.map((e, t) => /* @__PURE__ */ p("li", { children: [
								/* @__PURE__ */ p("strong", { children: [
									t + 1,
									". ",
									e.title
								] }),
								/* @__PURE__ */ f("p", { children: e.body }),
								t === 2 && /* @__PURE__ */ p("span", {
									className: "ms-id",
									children: [/* @__PURE__ */ f("code", { children: te }), /* @__PURE__ */ f(Z, { value: te })]
								})
							] }, e.title))
						}),
						/* @__PURE__ */ f("div", {
							className: "ms-actions",
							children: ne(I)
						})
					] }),
					D === "a7" && h && /* @__PURE__ */ p(d, { children: [
						z(m.flowA.a7Title, m.flowA.a7Hint),
						k.some((e) => e.online) ? /* @__PURE__ */ p("fieldset", {
							className: "ms-agents-pick",
							children: [/* @__PURE__ */ f("legend", { children: m.flowA.a7Pick }), k.map(({ runtime: e, isNew: t }) => /* @__PURE__ */ f(ya, {
								group: "capacity-runtime",
								runtime: e,
								isNew: t,
								checked: A?.runtime.id === e.id,
								onPick: () => S(e.id)
							}, e.id))]
						}) : /* @__PURE__ */ p("p", {
							className: "ms-callout ms-wizard__wait",
							role: "status",
							children: [/* @__PURE__ */ f("span", {
								className: "ms-dot",
								"data-tone": "run",
								"aria-hidden": "true"
							}), m.flowA.a7Waiting]
						}),
						!k.some((e) => e.online && e.isNew) && L >= ba && /* @__PURE__ */ p("div", {
							className: "ms-callout ms-callout--warn",
							children: [/* @__PURE__ */ f("p", { children: m.flowA.a7Slow(L) }), /* @__PURE__ */ f("ul", { children: m.flowA.a7Tips[h === "device" ? "device" : "cloud"].map((e) => /* @__PURE__ */ f("li", { children: e }, e)) })]
						}),
						/* @__PURE__ */ p("div", {
							className: "ms-actions",
							children: [ne(!A), /* @__PURE__ */ f("button", {
								type: "button",
								className: "ms-button",
								disabled: t,
								onClick: i,
								children: m.wiz.syncNow
							})]
						})
					] }),
					D === "a8" && /* @__PURE__ */ p(d, { children: [
						z(m.flowA.a8Title),
						A ? /* @__PURE__ */ f("p", {
							className: "ms-callout",
							children: m.flowA.a8Body(Bt(A.runtime))
						}) : /* @__PURE__ */ p("p", {
							className: "ms-callout ms-wizard__wait",
							role: "status",
							children: [/* @__PURE__ */ f("span", {
								className: "ms-dot",
								"data-tone": "run",
								"aria-hidden": "true"
							}), m.flowA.a7Waiting]
						}),
						/* @__PURE__ */ p("div", {
							className: "ms-actions",
							children: [/* @__PURE__ */ f("button", {
								type: "button",
								className: "ms-button ms-button--primary",
								disabled: !A,
								onClick: () => A && c(A.runtime.id),
								children: m.flowA.a8Cta
							}), /* @__PURE__ */ f("button", {
								type: "button",
								className: "ms-button",
								onClick: l,
								children: m.flowA.a8Done
							})]
						})
					] })
				]
			}, D)
		]
	});
}
function Sa({ board: e, busy: t, preset: r, onSync: i, onConnect: s, onPrepare: c, onTry: l, onDone: u }) {
	let m = q(), [h, g] = o(0), [_, v] = o(r?.runtimeId ?? null), y = a(new Set(e.agents.map((e) => e.id)));
	n(() => {
		r && (v(r.runtimeId), g(0));
	}, [r]);
	let b = _e[h], { groups: x, offline: S } = we(e), C = x.flatMap((e) => e.runtimes), w = C.find((e) => e.id === _) ?? C[0], T = w ? Te(w) : null, E = T && w ? m.flowB.agentName(T.name, w.kind === "unknown" ? null : m.agents.kinds[w.kind] ?? null) : "", D = w ? R(w.new_agent_url) ?? R(e.links.new_agent) : null, O = R(e.links.multica_agents), k = Oe(e, y.current), A = (e, t) => /* @__PURE__ */ f(va, {
		id: "ms-wiz-b",
		title: e,
		hint: t,
		meta: m.flowB.meta[b],
		needsYou: ve.has(b)
	}), j = (e = !1) => /* @__PURE__ */ f("button", {
		type: "button",
		className: "ms-button ms-button--primary",
		disabled: e,
		onClick: () => g(h + 1),
		children: m.wiz.next
	}), M = w ? m.flowB.runsOn(Tn(m, w.kind), T?.description ?? w.id) : "";
	return Nn(e) ? /* @__PURE__ */ f("div", {
		className: "ms-wizard",
		children: /* @__PURE__ */ f(Mn, { onConnect: s })
	}) : /* @__PURE__ */ p("div", {
		className: "ms-wizard",
		children: [
			/* @__PURE__ */ f(_a, {
				label: m.flowB.title,
				at: h,
				steps: _e.map((e) => ({
					key: e,
					label: m.flowB.steps[e]
				}))
			}),
			h > 0 && /* @__PURE__ */ p("button", {
				type: "button",
				className: "ms-link",
				onClick: () => g(h - 1),
				children: ["← ", m.wiz.back]
			}),
			/* @__PURE__ */ p("section", {
				"aria-labelledby": "ms-wiz-b",
				children: [
					b === "b1" && /* @__PURE__ */ p(d, { children: [
						A(m.flowB.b1Title, m.flowB.b1Hint),
						x.length === 0 && /* @__PURE__ */ f("p", {
							className: "ms-callout ms-callout--warn",
							children: m.flowB.b1None
						}),
						x.map((e) => /* @__PURE__ */ p("fieldset", {
							className: "ms-agents-pick",
							children: [
								/* @__PURE__ */ f("legend", { children: m.agents.kinds[e.kind] ?? e.kind }),
								e.kind === "unknown" && /* @__PURE__ */ p("details", {
									className: "ms-agents__naming",
									children: [/* @__PURE__ */ f("summary", { children: m.agents.namingTitle }), /* @__PURE__ */ f("p", { children: m.agents.unknownHint })]
								}),
								e.runtimes.map((e) => /* @__PURE__ */ f(ya, {
									group: "agent-runtime",
									runtime: e,
									checked: w?.id === e.id,
									onPick: () => v(e.id)
								}, e.id))
							]
						}, e.kind)),
						S.length > 0 && /* @__PURE__ */ p("div", {
							className: "ms-agents-pick",
							children: [/* @__PURE__ */ f("p", {
								className: "ms-result__label",
								children: m.flowB.b1OfflineTitle
							}), S.map((e) => /* @__PURE__ */ f(ya, {
								group: "agent-runtime-offline",
								runtime: e,
								checked: !1,
								onPick: () => void 0
							}, e.id))]
						}),
						/* @__PURE__ */ p("div", {
							className: "ms-actions",
							children: [j(!w), /* @__PURE__ */ f("button", {
								type: "button",
								className: x.length ? "ms-button" : "ms-button ms-button--primary",
								onClick: c,
								children: m.flowB.b1Prepare
							})]
						})
					] }),
					b === "b2" && w && T && /* @__PURE__ */ p(d, { children: [
						A(m.flowB.b2Title, m.flowB.b2Hint),
						/* @__PURE__ */ p("dl", {
							className: "ms-facts",
							children: [
								/* @__PURE__ */ p("div", {
									className: "ms-fact",
									children: [/* @__PURE__ */ f("dt", { children: m.flowB.fields.name }), /* @__PURE__ */ p("dd", { children: [/* @__PURE__ */ f("code", { children: E }), /* @__PURE__ */ f(Z, { value: E })] })]
								}),
								/* @__PURE__ */ p("div", {
									className: "ms-fact",
									children: [/* @__PURE__ */ f("dt", { children: m.flowB.fields.description }), /* @__PURE__ */ p("dd", { children: [M, /* @__PURE__ */ f(Z, { value: M })] })]
								}),
								/* @__PURE__ */ p("div", {
									className: "ms-fact",
									children: [/* @__PURE__ */ f("dt", { children: m.flowB.fields.executor }), /* @__PURE__ */ p("dd", { children: [
										T.executor || "—",
										" · ",
										T.model ?? m.flowB.defaultModel
									] })]
								}),
								/* @__PURE__ */ p("div", {
									className: "ms-fact",
									children: [/* @__PURE__ */ f("dt", { children: m.flowB.fields.runtime }), /* @__PURE__ */ f("dd", { children: w.name || w.id })]
								}),
								/* @__PURE__ */ p("div", {
									className: "ms-fact",
									children: [/* @__PURE__ */ f("dt", { children: m.flowB.fields.visibility }), /* @__PURE__ */ f("dd", { children: m.flowB.private })]
								}),
								/* @__PURE__ */ p("div", {
									className: "ms-fact",
									children: [/* @__PURE__ */ f("dt", { children: m.flowB.fields.share }), /* @__PURE__ */ f("dd", { children: m.flowB.shareNone })]
								})
							]
						}),
						/* @__PURE__ */ f("div", {
							className: "ms-actions",
							children: j()
						})
					] }),
					b === "b3" && w && /* @__PURE__ */ p(d, { children: [
						A(m.flowB.b3Title, m.flowB.b3Hint),
						!D && /* @__PURE__ */ f(Pn, {
							board: e,
							busy: t,
							onSync: i,
							onConnect: s
						}),
						/* @__PURE__ */ p("div", {
							className: "ms-actions",
							children: [D && /* @__PURE__ */ f("a", {
								className: "ms-button ms-button--primary",
								href: D,
								target: "_blank",
								rel: "noopener noreferrer",
								children: m.flowB.b3Open
							}), /* @__PURE__ */ f("button", {
								type: "button",
								className: "ms-button",
								onClick: () => g(h + 1),
								children: m.flowB.b3Done
							})]
						}),
						D && /* @__PURE__ */ f("small", {
							className: "ms-muted",
							children: m.flowB.b3Prefill
						})
					] }),
					b === "b4" && /* @__PURE__ */ p(d, { children: [
						A(m.flowB.b4Title),
						k.length ? /* @__PURE__ */ f("ul", {
							className: "ms-agent-list",
							children: k.map((e) => /* @__PURE__ */ p("li", { children: [
								/* @__PURE__ */ f("span", {
									className: "ms-avatar",
									"aria-hidden": "true",
									children: Ge(e.name)
								}),
								/* @__PURE__ */ p("span", { children: [/* @__PURE__ */ p("strong", { children: [e.name, /* @__PURE__ */ f("span", {
									className: "ms-badge",
									"data-tone": "ok",
									children: m.flowB.b4Ready
								})] }), /* @__PURE__ */ f("small", { children: /* @__PURE__ */ f(En, { runtime: e.runtime }) })] }),
								/* @__PURE__ */ f("button", {
									type: "button",
									className: "ms-button ms-button--primary ms-button--small",
									onClick: (t) => l(e.id, t.currentTarget),
									children: m.flowB.b4Try
								})
							] }, e.id))
						}) : /* @__PURE__ */ p("p", {
							className: "ms-callout ms-wizard__wait",
							role: "status",
							children: [/* @__PURE__ */ f("span", {
								className: "ms-dot",
								"data-tone": "run",
								"aria-hidden": "true"
							}), m.flowB.b4Waiting]
						}),
						/* @__PURE__ */ p("div", {
							className: "ms-actions",
							children: [/* @__PURE__ */ f("button", {
								type: "button",
								className: "ms-button",
								onClick: () => g(h + 1),
								children: m.wiz.next
							}), /* @__PURE__ */ f("button", {
								type: "button",
								className: "ms-button",
								disabled: t,
								onClick: i,
								children: m.wiz.syncNow
							})]
						})
					] }),
					b === "b5" && /* @__PURE__ */ p(d, { children: [
						A(m.flowB.b5Title, m.flowB.b5Hint),
						k.some((e) => R(e.settings_url)) ? /* @__PURE__ */ f("ul", {
							className: "ms-agent-list",
							children: k.filter((e) => R(e.settings_url)).map((e) => /* @__PURE__ */ p("li", { children: [
								/* @__PURE__ */ f("span", {
									className: "ms-avatar",
									"aria-hidden": "true",
									children: Ge(e.name)
								}),
								/* @__PURE__ */ f("span", { children: /* @__PURE__ */ f("strong", { children: e.name }) }),
								/* @__PURE__ */ f("a", {
									className: "ms-button ms-button--small",
									href: R(e.settings_url),
									target: "_blank",
									rel: "noopener noreferrer",
									children: m.flowB.b5Settings
								})
							] }, e.id))
						}) : !O && /* @__PURE__ */ f(Pn, {
							board: e,
							busy: t,
							onSync: i,
							onConnect: s
						}),
						/* @__PURE__ */ p("div", {
							className: "ms-actions",
							children: [O && !k.some((e) => R(e.settings_url)) && /* @__PURE__ */ f("a", {
								className: "ms-button",
								href: O,
								target: "_blank",
								rel: "noopener noreferrer",
								children: m.flowB.b5Open
							}), /* @__PURE__ */ f("button", {
								type: "button",
								className: "ms-button ms-button--primary",
								onClick: u,
								children: m.flowB.b5Done
							})]
						})
					] })
				]
			}, b)
		]
	});
}
// src/App.tsx
function Ca(e, t, n) {
	return t.kind === "decide_stalled" && n?.elapsed_s ? e.needs.stalledFor(t.title ?? "", e.duration(n.elapsed_s * 1e3)) : t.kind === "reconnect" ? t.reason_code === "not_configured" || t.reason_code === "not_connected" ? e.needs.kinds.reconnect("") : t.primary_action === "sign_in" ? e.needs.signIn : e.pill.unreachable : (e.needs.kinds[t.kind] ?? e.needs.other)(t.title ?? "");
}
function wa(e, t, n, r) {
	if (t.kind === "reconnect" && z(t.reason_code, r)) return e.needs.portForward;
	if (t.kind === "confirm_result") {
		let r = ar(e, t.reason_code);
		if (r) return r;
		let i = A(n);
		return i ? e.needs.commitToCheck(i.slice(0, 7)) : e.needs.resultToCheck;
	}
	return e.reasonText(t.reason_code);
}
function Ta({ board: e, busy: t, onAction: n }) {
	let r = q(), i = e.needs_you, a = In(r, e.connection.last_sync_at), { shown: o, more: s } = K(i), c = (i, a) => {
		let o = e.tasks.find((e) => e.ref === i.task_ref);
		return /* @__PURE__ */ p("li", {
			"data-tone": i.kind === "decide_failed" ? "fail" : "warn",
			children: [
				/* @__PURE__ */ f("span", {
					className: "ms-dot",
					"aria-hidden": "true"
				}),
				/* @__PURE__ */ p("div", {
					className: "ms-needs__text",
					children: [/* @__PURE__ */ f("strong", { children: Ca(r, i, o) }), /* @__PURE__ */ f("span", { children: wa(r, i, o, e.connection) })]
				}),
				/* @__PURE__ */ f("div", {
					className: "ms-needs__actions",
					children: P(i).map((a) => {
						let s = a.action === "launch_again" && He(e.connection), c = o ? L(o, a.action) : null;
						return /* @__PURE__ */ f("button", {
							type: "button",
							className: `ms-button${a.primary && !c ? " ms-button--primary" : ""}`,
							disabled: t && a.action !== "view_result" || s || !!c,
							title: s ? r.launchBlocked : c ? r.rerunBlocked : void 0,
							onClick: (e) => n(a.action, o, i, e.currentTarget),
							children: r.actionLabel(a.action)
						}, a.action);
					})
				})
			]
		}, `${i.kind}-${i.task_ref ?? a}`);
	};
	return /* @__PURE__ */ p("section", {
		className: "ms-needs",
		"data-empty": i.length === 0,
		"aria-labelledby": "ms-needs-title",
		children: [/* @__PURE__ */ p("header", {
			className: "ms-needs__head",
			children: [/* @__PURE__ */ p("h2", {
				id: "ms-needs-title",
				children: [r.needs.title, i.length > 0 && /* @__PURE__ */ f("span", {
					className: "ms-count",
					children: i.length
				})]
			}), /* @__PURE__ */ f("p", {
				className: "ms-muted",
				children: r.desk.summary(D(e.counts), i.length)
			})]
		}), i.length === 0 ? /* @__PURE__ */ p("p", {
			className: "ms-needs__empty",
			children: [
				/* @__PURE__ */ f("span", {
					className: "ms-dot ms-dot--ok",
					"aria-hidden": "true"
				}),
				r.needs.empty,
				/* @__PURE__ */ f("span", {
					className: "ms-muted",
					children: r.needs.lastSync(a)
				})
			]
		}) : /* @__PURE__ */ p(d, { children: [/* @__PURE__ */ f("ul", {
			className: "ms-needs__list",
			children: o.map(c)
		}), s.length > 0 && /* @__PURE__ */ p("details", {
			className: "ms-needs__more",
			children: [/* @__PURE__ */ f("summary", { children: r.needs.more(s.length) }), /* @__PURE__ */ f("ul", {
				className: "ms-needs__list",
				children: s.map((e, t) => c(e, o.length + t))
			})]
		})] })]
	});
}
function Ea({ board: e, task: t, selected: n, moved: r, busy: i, mark: a, related: o, onOpen: s, onAction: c, onFlowHover: l }) {
	let u = q(), m = C[t.status_code] ?? "idle", { action: h, primary: g } = t.card_action, _ = t.flow?.id ?? null;
	return /* @__PURE__ */ p("article", {
		className: "ms-tcard",
		"data-tone": m,
		"data-selected": n,
		"data-moved": r,
		"data-flow": _ ? a ?? 0 : void 0,
		"data-related": o || void 0,
		..._ ? {
			onMouseEnter: () => l(_),
			onMouseLeave: () => l(null),
			onFocus: () => l(_),
			onBlur: () => l(null)
		} : {},
		children: [/* @__PURE__ */ p("button", {
			type: "button",
			className: "ms-tcard__main",
			"aria-pressed": n,
			onClick: (e) => s(e.currentTarget),
			children: [
				/* @__PURE__ */ p("span", {
					className: "ms-tcard__top",
					children: [
						/* @__PURE__ */ p("span", {
							className: "ms-status",
							"data-tone": m,
							children: [/* @__PURE__ */ f("span", {
								className: "ms-dot",
								"aria-hidden": "true"
							}), or(u, t)]
						}),
						N(t) && /* @__PURE__ */ f("span", {
							className: "ms-badge",
							children: u.dismissedTag
						}),
						t.decision_pending && /* @__PURE__ */ f("span", {
							className: "ms-badge",
							"data-tone": "warn",
							children: u.yourCall
						}),
						t.feedback?.many_tasks && /* @__PURE__ */ f("span", {
							className: "ms-badge",
							"data-tone": "warn",
							title: u.feedback.many(t.feedback.task_count),
							children: u.feedback.manyShort(t.feedback.task_count)
						}),
						/* @__PURE__ */ f(Zn, {
							task: t,
							mark: a
						}),
						o && /* @__PURE__ */ f("span", {
							className: "ms-sr",
							children: u.flowGroup.related
						})
					]
				}),
				/* @__PURE__ */ p("span", {
					className: "ms-tcard__head",
					children: [/* @__PURE__ */ f("strong", {
						className: "ms-tcard__title",
						children: t.title
					}), t.multica.identifier && /* @__PURE__ */ f("code", {
						className: "ms-tcard__id",
						children: t.multica.identifier
					})]
				}),
				/* @__PURE__ */ p("span", {
					className: "ms-tcard__meta",
					children: [
						/* @__PURE__ */ f("span", {
							className: "ms-avatar ms-avatar--sm",
							"aria-hidden": "true",
							children: Ge(ze(e, t.agent))
						}),
						/* @__PURE__ */ f("span", {
							className: "ms-tcard__agent",
							children: ze(e, t.agent)
						}),
						t.elapsed_s != null && /* @__PURE__ */ p(d, { children: [/* @__PURE__ */ f("span", {
							"aria-hidden": "true",
							children: "·"
						}), /* @__PURE__ */ f("span", { children: u.duration(t.elapsed_s * 1e3) })] })
					]
				})
			]
		}), /* @__PURE__ */ p("div", {
			className: "ms-tcard__foot",
			children: [/* @__PURE__ */ f("span", {
				className: "ms-tcard__next",
				children: nr(u, t)
			}), /* @__PURE__ */ f("button", {
				type: "button",
				className: `ms-button ms-button--small${g ? " ms-button--primary" : ""}`,
				disabled: i && j.has(h) || h === "launch_again" && He(e.connection) || !!L(t, h),
				title: h === "launch_again" && He(e.connection) ? u.launchBlocked : L(t, h) ? u.rerunBlocked : void 0,
				onClick: (e) => [
					"view",
					"view_result",
					"decide"
				].includes(h) ? s(e.currentTarget) : c(h, e.currentTarget),
				children: u.actionLabel(h)
			})]
		})]
	});
}
function Da({ board: e, openRef: t, moved: n, busy: r, onOpen: i, onAction: a }) {
	let s = q(), c = w(e.tasks), [l, u] = o(null), d = l ?? e.tasks.find((e) => e.ref === t)?.flow?.id ?? null;
	return /* @__PURE__ */ f("div", {
		className: "ms-columns",
		role: "region",
		"aria-label": s.desk.label,
		children: E(e.tasks).map(({ stage: o, tasks: l }, m) => {
			let h = l.some((e) => [
				"handing_off",
				"queued",
				"running",
				"retrying"
			].includes(e.status_code)) || o === "needs_confirm" && l.length > 0;
			return /* @__PURE__ */ p("section", {
				className: "ms-column",
				"data-stage": o,
				"data-flowing": h,
				"data-empty": l.length === 0,
				"aria-label": s.desk.columnCount(s.stage[o], l.length),
				children: [/* @__PURE__ */ p("header", {
					className: "ms-column__head",
					children: [
						/* @__PURE__ */ f("span", {
							className: "ms-column__n",
							"aria-hidden": "true",
							children: m + 1
						}),
						/* @__PURE__ */ f("strong", {
							className: "ms-column__name",
							children: s.stage[o]
						}),
						/* @__PURE__ */ f("span", {
							className: "ms-column__count",
							"aria-hidden": "true",
							children: l.length
						})
					]
				}), /* @__PURE__ */ f("div", {
					className: "ms-column__body",
					children: l.length ? l.map((o) => /* @__PURE__ */ f(Ea, {
						board: e,
						task: o,
						selected: t === o.ref,
						moved: n.has(o.ref),
						busy: r,
						mark: o.flow ? c.get(o.flow.id) : void 0,
						related: !!(d && o.flow?.id === d && t !== o.ref),
						onFlowHover: u,
						onOpen: (e) => i(o, e),
						onAction: (e, t) => a(e, o, t)
					}, o.ref)) : /* @__PURE__ */ f("p", {
						className: "ms-column__empty",
						children: s.desk.columnEmpty
					})
				})]
			}, o);
		})
	});
}
function Oa({ board: e, onLaunch: t, onAgents: n, onConnect: r, onPrepare: i, onNew: a }) {
	let o = q(), s = e.agents.filter(wn);
	return /* @__PURE__ */ p("div", {
		className: "ms-start",
		children: [fe(e).next === "launch" ? /* @__PURE__ */ p("section", {
			className: "ms-card ms-start__main",
			"aria-labelledby": "ms-start-title",
			children: [
				/* @__PURE__ */ f("h2", {
					id: "ms-start-title",
					children: o.empty.title
				}),
				/* @__PURE__ */ f("p", {
					className: "ms-start__body",
					children: o.empty.body
				}),
				/* @__PURE__ */ f("p", {
					className: "ms-example",
					children: s[0] ? o.empty.example(s[0].name || s[0].id.slice(0, 8)) : o.empty.exampleNoAgent
				}),
				/* @__PURE__ */ f("div", {
					className: "ms-actions",
					children: /* @__PURE__ */ p("button", {
						type: "button",
						className: "ms-button ms-button--primary ms-button--large",
						onClick: t,
						children: [o.empty.cta, " →"]
					})
				})
			]
		}) : /* @__PURE__ */ f(jn, {
			board: e,
			onConnect: r,
			onPrepare: i,
			onNew: a,
			onLaunch: () => t()
		}), /* @__PURE__ */ p("section", {
			className: "ms-card",
			"aria-labelledby": "ms-online-title",
			children: [
				/* @__PURE__ */ f("h3", {
					id: "ms-online-title",
					className: "ms-card__title",
					children: o.empty.agentsTitle
				}),
				s.length ? /* @__PURE__ */ f("ul", {
					className: "ms-agent-list",
					children: s.map((e) => /* @__PURE__ */ p("li", { children: [
						/* @__PURE__ */ f("span", {
							className: "ms-avatar",
							"aria-hidden": "true",
							children: Ge(e.name)
						}),
						/* @__PURE__ */ p("span", { children: [/* @__PURE__ */ f("strong", { children: e.name }), /* @__PURE__ */ f("small", { children: /* @__PURE__ */ f(En, { runtime: e.runtime }) })] }),
						/* @__PURE__ */ p("span", {
							className: "ms-status",
							"data-tone": "ok",
							children: [/* @__PURE__ */ f("span", {
								className: "ms-dot",
								"aria-hidden": "true"
							}), o.agents.online]
						})
					] }, e.id))
				}) : /* @__PURE__ */ f("p", {
					className: "ms-muted",
					children: o.empty.noAgents
				}),
				/* @__PURE__ */ p("button", {
					type: "button",
					className: "ms-link",
					onClick: n,
					children: [o.nav.agents, " →"]
				})
			]
		})]
	});
}
var ka = () => {
	let e = typeof location > "u" ? null : new URLSearchParams(location.search).get("task");
	return e ? {
		key: e,
		reads: 0,
		quiet: !1
	} : null;
};
function Aa(e, t) {
	let n = A(t.task)?.slice(0, 7) ?? null, r = M(t.task);
	if (t.action === "confirm_result" && r?.via === "bot") return e.confirm.confirmBot(r.name, n);
	if (t.action === "dismiss" && t.task.status_detail?.reason_code === "feedback_waiting") return e.confirm.dismissFeedbackWaiting;
	let i = e.confirm[t.action].body(n);
	return t.action === "rerun" && t.task.rerun_warnings?.includes("rerun_after_delivery") ? `${i} ${e.confirm.rerunAfterDelivery}` : i;
}
function ja() {
	let e = l(), r = u().active ?? !0, i = q(), [s, c] = o(null), [h, g] = o(""), [_, v] = o(!1), [y, b] = o("desk"), [x, C] = o(null), [T, E] = o(null), [D, A] = o(!1), [j, N] = o({
		capacity: 0,
		newAgent: 0
	}), [P, F] = o(null), [I, ee] = o(() => {
		let e = typeof location > "u" ? null : new URLSearchParams(location.search).get("wizard");
		return wi.includes(e) ? e : null;
	}), [L, R] = o(null), [te, z] = o(0), ne = a(null), [re, ie] = o(null), [B, ae] = o(null), [V, oe] = o(null), [se, ce] = o(null), [le, H] = o(/* @__PURE__ */ new Set()), [ue, de] = o([]), pe = a(null), U = a(null), me = a(ka()), W = t((e, t = "ok") => {
		let n = Date.now() + Math.random();
		de((r) => [...r.slice(-2), {
			id: n,
			text: e,
			tone: t
		}]), window.setTimeout(() => de((e) => e.filter((e) => e.id !== n)), 6e3);
	}, []), G = t(async () => {
		try {
			let t = await e.get(`${Y}/board?locale=${encodeURIComponent(Ct())}`, { redirect: "error" });
			if (!S(t)) throw Error("malformed");
			let n = new Map(t.tasks.map((e) => [e.ref, e.stage]));
			if (pe.current) {
				let e = /* @__PURE__ */ new Set();
				for (let n of t.tasks) {
					let t = pe.current.get(n.ref);
					t && t !== n.stage && e.add(n.ref), t && t !== "needs_confirm" && n.stage === "needs_confirm" && W(i.toasts.resultBack(n.title), "warn");
				}
				e.size && (H(e), window.setTimeout(() => H(/* @__PURE__ */ new Set()), 1800));
			}
			pe.current = n, ft(t.connection.status === "connected", t.connection.last_sync_at), c(t), g("");
			let r = me.current;
			if (r) {
				let e = Ae(t, r.key);
				r.reads += 1, e ? (me.current = null, C(e.ref), b("desk"), E("task")) : r.reads >= 3 && (me.current = null, r.quiet || W(i.toasts.taskNotFound, "warn"));
			}
		} catch (e) {
			let { text: t, hint: n } = un(i, e);
			ft(!1, null), c(null), g(i.backend.unavailable(t, n));
		}
	}, [
		e,
		W,
		i
	]), he = Ue(s?.connection);
	n(() => {
		if (!r) return;
		G();
		let e = window.setInterval(() => void G(), he);
		return () => window.clearInterval(e);
	}, [
		r,
		G,
		he
	]), n(() => {
		let e = () => {
			let e = ka();
			e && (me.current = e, G());
		};
		return window.addEventListener("popstate", e), () => window.removeEventListener("popstate", e);
	}, [G]);
	let ge = async (e, t) => {
		v(!0);
		try {
			await t(), W(e);
		} catch (e) {
			W(fn(i, e), "fail");
		} finally {
			v(!1), G();
		}
	}, _e = () => {
		let e = U.current;
		U.current = null, window.setTimeout(() => e?.focus(), 0);
	}, ve = t(() => {
		E(null), _e();
	}, []), ye = (e, t) => {
		U.current = t, C(e), b("desk"), E("task");
	}, be = (e) => {
		U.current = e ?? document.activeElement, A(!0), E("connect");
	}, xe = (e) => {
		U.current = e ?? document.activeElement, b("desk"), E("launch");
	}, Se = (e, t) => {
		t && (U.current = t), N((t) => t[e] ? t : {
			...t,
			[e]: 1
		}), E(e);
	}, Ce = (e) => {
		N((t) => ({
			...t,
			[e]: t[e] + 1
		})), ve();
	}, we = (e, t) => {
		ne.current = t, ee(e);
	}, Te = () => {
		let e = ne.current;
		ne.current = null, ee(null), window.setTimeout(() => e?.focus(), 0);
	}, Ee = a(!1), [De, Oe] = o(!1), ke = async () => {
		if (!Ee.current) {
			Ee.current = !0, Oe(!0);
			try {
				await e.post(`${Y}/sync`, {});
			} catch (e) {
				W(fn(i, e), "fail");
			} finally {
				await G(), Ee.current = !1, Oe(!1);
			}
		}
	}, je = () => void ke(), Me = async (t) => {
		c((e) => e && {
			...e,
			connection: {
				...e.connection,
				sync_interval_s: t
			}
		});
		try {
			await e.post(`${Y}/settings`, { sync_interval_s: t }), W(i.sync.saved(i.sync.choices[t] ?? `${t}`));
		} catch (e) {
			W(fn(i, e), "fail");
		} finally {
			G();
		}
	}, Ne = async (t) => {
		let n = t ? 10 : 0;
		c((e) => e && {
			...e,
			connection: {
				...e.connection,
				feedback_rounds: n
			}
		});
		try {
			await e.post(`${Y}/settings`, { feedback_rounds: n }), W(t ? i.feedback.savedOn : i.feedback.savedOff);
		} catch (e) {
			W(fn(i, e), "fail");
		} finally {
			G();
		}
	}, Pe = (e, t, n, r) => {
		if (e === "view" || e === "view_result" || e === "decide") t && ye(t.ref, n);
		else if (e === "confirm_result" || e === "cancel" || e === "rerun" || e === "dismiss" || e === "abandon") t && oe({
			action: e,
			task: t,
			taskId: k(t, r)
		});
		else if (e === "add_feedback") t && ce(t);
		else if (e === "wait") W(i.toasts.waiting);
		else if (e === "sync_now") je();
		else if (e === "sign_in" || e === "check_connection") be(n);
		else if (e === "launch_again") {
			if (He(s?.connection)) {
				W(i.launchBlocked, "warn");
				return;
			}
			ae(t ?? null), ie(t?.agent.id ?? null), xe(n);
		}
	}, Fe = async (t, n) => {
		let r = se;
		ce(null), r && await ge(i.feedback.sent(r.agent.name || r.agent.id), () => e.post(`${Y}/feedback`, {
			ref: r.ref,
			final_task_id: r.feedback?.final_task_id ?? void 0,
			text: t,
			user_confirmed: !0,
			...n.length ? { stage_ids: n } : {}
		}));
	}, Ie = async () => {
		let t = V;
		if (oe(null), !t) return;
		if (t.action === "disconnect") {
			await ge(i.toasts.disconnected, () => e.post(`${Y}/connection/disconnect`, { user_confirmed: !0 }));
			return;
		}
		let { task: n, taskId: r } = t;
		if (t.action === "confirm_result") {
			let t = O(n);
			if (!t) {
				W(i.friendly("unknown_resumption"), "fail");
				return;
			}
			let r = M(n);
			await ge(r?.via === "bot" ? i.toasts.confirmedBot(r.name) : i.toasts.confirmed, () => e.post(`${Y}/resumptions/ack`, {
				correlation_id: n.correlation_id,
				final_task_id: t,
				local_ref: `manual:${(/* @__PURE__ */ new Date()).toISOString()}`,
				user_confirmed: !0
			}));
		} else t.action === "dismiss" || t.action === "abandon" ? await ge(t.action === "abandon" ? i.toasts.abandoned : i.toasts.dismissed, () => e.post(`${Y}/dismiss`, {
			ref: n.ref,
			user_confirmed: !0
		})) : r ? await ge(t.action === "cancel" ? i.toasts.cancelRequested : i.toasts.rerunStarted, () => e.post(`${Y}/tasks/${encodeURIComponent(r)}/${t.action}`, { user_confirmed: !0 })) : W(i.genericError, "fail");
	}, K = s?.tasks.find((e) => e.ref === x) ?? null, Re = s?.connection, Be = Re?.status === "connected", Ve = V && V.action !== "disconnect" ? i.confirm[V.action] : null;
	return /* @__PURE__ */ p("div", {
		className: "ms-app",
		lang: i.lang,
		children: [
			/* @__PURE__ */ f("style", { children: m }),
			/* @__PURE__ */ p("header", {
				className: "ms-topbar",
				children: [
					/* @__PURE__ */ p("div", {
						className: "ms-brand",
						children: [/* @__PURE__ */ f("span", {
							className: "ms-brand__mark",
							"aria-hidden": "true"
						}), /* @__PURE__ */ p("div", { children: [/* @__PURE__ */ f("strong", { children: "Agent Farm" }), /* @__PURE__ */ f("small", { children: i.brandTagline })] })]
					}),
					/* @__PURE__ */ f("nav", {
						className: "ms-tabs",
						"aria-label": i.nav.label,
						children: ["desk", "agents"].map((e) => /* @__PURE__ */ p("button", {
							type: "button",
							className: "ms-tab",
							"aria-current": y === e ? "page" : void 0,
							onClick: () => b(e),
							children: [i.nav[e], e === "desk" && s && Le(s.needs_you) > 0 && /* @__PURE__ */ f("span", {
								className: "ms-count",
								"aria-label": i.needs.title,
								children: Le(s.needs_you)
							})]
						}, e))
					}),
					/* @__PURE__ */ p("div", {
						className: "ms-topbar__end",
						children: [s && /* @__PURE__ */ f(Dr, {
							board: s,
							onOpen: () => be()
						}), Be && /* @__PURE__ */ f("button", {
							type: "button",
							className: `ms-button ms-topbar__launch${s && fe(s).next === "launch" ? " ms-button--primary" : ""}`,
							onClick: (e) => xe(e.currentTarget),
							children: i.launch.title
						})]
					})
				]
			}),
			s && Re?.status !== "not_connected" && /* @__PURE__ */ f(Ir, {
				connection: s.connection,
				syncing: De,
				onSyncNow: je,
				onInterval: (e) => void Me(e),
				onFeedback: (e) => void Ne(e)
			}),
			/* @__PURE__ */ p("div", {
				className: "ms-body",
				children: [
					/* @__PURE__ */ p("main", {
						className: "ms-main",
						children: [
							h && /* @__PURE__ */ f("p", {
								className: "ms-callout ms-callout--fail",
								role: "alert",
								children: h
							}),
							!s && !h && /* @__PURE__ */ f("p", {
								className: "ms-muted ms-loading",
								role: "status",
								children: "…"
							}),
							s && y === "desk" && (Re?.status === "not_connected" && s.tasks.length === 0 ? /* @__PURE__ */ p(d, { children: [/* @__PURE__ */ f(Or, { onConnect: () => be() }), /* @__PURE__ */ f(Pr, {
								board: s,
								compact: !0
							})] }) : /* @__PURE__ */ p(d, { children: [
								/* @__PURE__ */ f(Ta, {
									board: s,
									busy: _,
									onAction: (e, t, n, r) => Pe(e, t, r, n)
								}),
								/* @__PURE__ */ f(Pr, {
									board: s,
									compact: Re?.status === "not_connected"
								}),
								s.tasks.length === 0 && Be ? /* @__PURE__ */ f(Oa, {
									board: s,
									onLaunch: () => xe(),
									onAgents: () => b("agents"),
									onConnect: (e) => be(e),
									onPrepare: (e) => Se("capacity", e),
									onNew: (e) => Se("newAgent", e)
								}) : /* @__PURE__ */ f(Da, {
									board: s,
									openRef: T === "task" ? x : null,
									moved: le,
									busy: _,
									onOpen: (e, t) => ye(e.ref, t),
									onAction: (e, t, n) => Pe(e, t, n)
								})
							] })),
							s && y === "agents" && /* @__PURE__ */ f(Sr, {
								board: s,
								busy: _,
								onNote: (e) => W(e, "warn"),
								onSync: je,
								onConnect: () => be(),
								onOpenTask: (e, t) => ye(e, t),
								onNew: (e) => Se("newAgent", e),
								onPrepare: (e) => Se("capacity", e),
								onLaunch: (e, t) => {
									U.current = t, ie(e), b("desk"), E("launch");
								}
							})
						]
					}),
					s && T === "task" && K && /* @__PURE__ */ f(gn, {
						labelId: "ms-detail-title",
						eyebrow: K.decision_pending ? i.decideEyebrow(i.statusWords(K.status_code).label) : i.stage[K.stage] ?? "",
						title: K.title,
						expandable: !0,
						onClose: ve,
						children: /* @__PURE__ */ f(hr, {
							task: K,
							runtime: Gt(s, K),
							runtimes: s.runtimes,
							agentLine: ze(s, K.agent),
							chatUrl: s.agents.find((e) => e.id === K.agent.id)?.chat_url,
							busy: _,
							launchBlocked: He(s.connection),
							onAction: (e) => Pe(e, K, null),
							flowMark: K.flow ? w(s.tasks).get(K.flow.id) : void 0,
							onOpenStep: (e) => C(e),
							flowTasks: s.tasks,
							runtimeFor: (e) => Gt(s, e),
							webUrlHint: s.connection.web_url_hint,
							onFixWebUrl: () => be()
						})
					}),
					s && j.capacity > 0 && /* @__PURE__ */ f(gn, {
						labelId: "ms-capacity-title",
						title: i.flowA.title,
						hidden: T !== "capacity",
						onClose: ve,
						children: /* @__PURE__ */ f(xa, {
							board: s,
							busy: _,
							deployDone: te,
							onSync: je,
							onConnect: () => be(),
							onDone: () => Ce("capacity"),
							onDeploy: (e, t) => we(e, t),
							onBuild: (e) => {
								F({
									runtimeId: e,
									at: Date.now()
								}), Se("newAgent");
							}
						}, j.capacity)
					}),
					s && j.newAgent > 0 && /* @__PURE__ */ f(gn, {
						labelId: "ms-agent-title",
						title: i.flowB.title,
						hidden: T !== "newAgent",
						onClose: ve,
						children: /* @__PURE__ */ f(Sa, {
							board: s,
							busy: _,
							preset: P,
							onSync: je,
							onConnect: () => be(),
							onDone: () => Ce("newAgent"),
							onPrepare: () => Se("capacity"),
							onTry: (e, t) => {
								U.current = t, ie(e), b("desk"), E("launch");
							}
						}, j.newAgent)
					}),
					s && T === "launch" && Be && /* @__PURE__ */ f(gn, {
						labelId: "ms-launch-title",
						title: i.launch.title,
						onClose: () => {
							ie(null), ae(null), ve();
						},
						children: /* @__PURE__ */ f(ga, {
							board: s,
							initialAgentId: re,
							from: B,
							onSetup: () => {
								ie(null), ae(null), E(null), b("agents"), U.current = null, window.setTimeout(() => document.getElementById("ms-agents-title")?.focus(), 0);
							},
							onDone: (e, t) => {
								W(e), ie(null), ae(null), E(null), t ? me.current = {
									key: t,
									reads: 0,
									quiet: !0
								} : _e(), G();
							}
						})
					}),
					s && D && /* @__PURE__ */ f(gn, {
						labelId: "ms-connect-title",
						title: Re?.status === "not_connected" ? i.connect.title : i.connect.editTitle,
						hidden: T !== "connect",
						onClose: ve,
						children: /* @__PURE__ */ f(Er, {
							board: s,
							active: T === "connect",
							busy: _,
							prefill: L,
							onDeploy: (e, t) => we(e, t),
							onDone: (e) => {
								W(i.toasts.connected(e)), E(null), _e(), G();
							},
							onDisconnect: () => oe({ action: "disconnect" }),
							onWebUrlSaved: (e) => {
								W(i.toasts.webUrlSaved(e)), G();
							}
						})
					})
				]
			}),
			s && I && /* @__PURE__ */ f(pa, {
				flow: I,
				seed: {
					multicaUrl: s.connection.multica_url,
					workspaceId: s.connection.workspace_id
				},
				onClose: Te,
				onSwitch: (e) => ee(e),
				onFinish: (e) => {
					ne.current = null, ee(null), "device" in e ? (b("agents"), z(Date.now()), Se("capacity")) : (R({
						...e,
						at: Date.now()
					}), be(null));
				}
			}, I),
			V && (Ve && V.action !== "disconnect" ? /* @__PURE__ */ f(_n, {
				title: Ve.title(V.task.title),
				body: Aa(i, V),
				yes: Ve.yes,
				danger: V.action === "cancel",
				onYes: () => void Ie(),
				onNo: () => oe(null)
			}) : /* @__PURE__ */ f(_n, {
				title: i.connect.dangerTitle,
				body: i.connect.disconnectConfirm,
				yes: i.connect.dangerTitle,
				danger: !0,
				onYes: () => void Ie(),
				onNo: () => oe(null)
			})),
			se && /* @__PURE__ */ f(Cn, {
				task: se,
				agentcore: s?.agents.find((e) => e.id === se.agent.id)?.runtime?.kind === "agentcore",
				onSend: (e, t) => void Fe(e, t),
				onNo: () => ce(null)
			}),
			/* @__PURE__ */ f("div", {
				className: "ms-toasts",
				"aria-live": "polite",
				"aria-atomic": "false",
				children: ue.map((e) => /* @__PURE__ */ p("div", {
					className: "ms-toast",
					"data-tone": e.tone,
					role: "status",
					children: [/* @__PURE__ */ f("span", {
						className: "ms-dot",
						"aria-hidden": "true"
					}), e.text]
				}, e.id))
			})
		]
	});
}
export { ja as default };

//# sourceMappingURL=index.mjs.map