import React from 'react';
import { Zap, ArrowRight, Wrench, ShieldCheck, Globe } from 'lucide-react';

interface FooterProps {
  setActiveView: (view: string) => void;
  openTriageWizard: () => void;
}

export const Footer: React.FC<FooterProps> = ({ setActiveView, openTriageWizard }) => {
  return (
    <>
      <section className="bg-nb-yellow-dots border-t-2 border-black py-16">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 text-center">
          <div className="inline-block px-4 py-1.5 bg-white border-2 border-black rounded-full text-xs font-extrabold uppercase tracking-wider text-black mb-4 nb-shadow-sm">
            Zero-Waste Right-To-Repair
          </div>
          <h2 className="font-display font-extrabold text-4xl sm:text-5xl lg:text-6xl tracking-tighter text-black leading-none mb-5">
            DON&apos;T TOSS IT. <br />
            <span className="nb-text-stroke">REVIVE IT</span> TODAY.
          </h2>
          <p className="text-base sm:text-lg text-black/85 font-medium mb-8 max-w-2xl mx-auto">
            Run an instant symptom check, verify spare parts within 2 km, or book a vetted community fixer in under 60 seconds.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-4">
            <button
              onClick={openTriageWizard}
              className="px-8 py-4 bg-black text-[#ffe17c] hover:bg-[#171e19] rounded-xl font-display font-extrabold text-base tracking-tight flex items-center gap-2 nb-btn-lg"
            >
              <span>Start Free Triage Now</span>
              <ArrowRight className="w-5 h-5" />
            </button>
            <button
              onClick={() => setActiveView('map')}
              className="px-7 py-4 bg-white text-black hover:bg-[#b7c6c2] rounded-xl font-bold text-sm nb-btn"
            >
              Explore Local Fixers
            </button>
          </div>
        </div>
      </section>

      <footer className="bg-[#171e19] text-white border-t-2 border-black pt-14 pb-24 md:pb-14">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 md:grid-cols-4 gap-8 pb-12 border-b-2 border-[#272727]">
            <div className="md:col-span-1">
              <div className="flex items-center gap-2.5 mb-4">
                <div className="w-10 h-10 bg-[#ffe17c] text-black border-2 border-black font-extrabold text-sm rounded-lg flex items-center justify-center">
                  <Zap className="w-5 h-5 fill-black text-black" />
                </div>
                <span className="font-display font-extrabold text-lg tracking-tight text-white">
                  REVIVE NETWORK
                </span>
              </div>
              <p className="text-xs text-[#b7c6c2] leading-relaxed mb-5">
                Decentralized repair triage platform intercepting household electronics before they reach landfills.
                Powered by local technician networks, community repair cafes, and salvaged parts exchanges.
              </p>
              <div className="flex items-center gap-2.5">
                <button
                  onClick={() => setActiveView('home')}
                  aria-label="Repair Triage"
                  className="w-10 h-10 bg-[#272727] border-2 border-neutral-500 rounded-lg flex items-center justify-center text-white hover:bg-[#ffe17c] hover:text-black hover:border-black transition-colors"
                >
                  <Wrench className="w-4 h-4" />
                </button>
                <button
                  onClick={() => setActiveView('diy')}
                  aria-label="Safety Standards"
                  className="w-10 h-10 bg-[#272727] border-2 border-neutral-500 rounded-lg flex items-center justify-center text-white hover:bg-[#ffe17c] hover:text-black hover:border-black transition-colors"
                >
                  <ShieldCheck className="w-4 h-4" />
                </button>
                <button
                  onClick={() => setActiveView('impact')}
                  aria-label="Environmental Impact"
                  className="w-10 h-10 bg-[#272727] border-2 border-neutral-500 rounded-lg flex items-center justify-center text-white hover:bg-[#ffe17c] hover:text-black hover:border-black transition-colors"
                >
                  <Globe className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div>
              <div className="text-xs font-extrabold uppercase tracking-wider text-[#ffe17c] mb-3.5">
                Electrical Categories
              </div>
              <ul className="space-y-2.5 text-xs text-[#b7c6c2] font-medium">
                <li>
                  <button onClick={() => setActiveView('database')} className="hover:text-[#ffe17c] transition-colors">
                    Climate &amp; Airflow (Fans &amp; Heaters)
                  </button>
                </li>
                <li>
                  <button onClick={() => setActiveView('database')} className="hover:text-[#ffe17c] transition-colors">
                    Large Appliances (Washers &amp; Fridges)
                  </button>
                </li>
                <li>
                  <button onClick={() => setActiveView('database')} className="hover:text-[#ffe17c] transition-colors">
                    Kitchen Electronics (Mixers &amp; Purifiers)
                  </button>
                </li>
                <li>
                  <button onClick={() => setActiveView('database')} className="hover:text-[#ffe17c] transition-colors">
                    Personal &amp; IT (Laptops &amp; Monitors)
                  </button>
                </li>
              </ul>
            </div>

            <div>
              <div className="text-xs font-extrabold uppercase tracking-wider text-[#ffe17c] mb-3.5">
                Platform &amp; Tools
              </div>
              <ul className="space-y-2.5 text-xs text-[#b7c6c2] font-medium">
                <li>
                  <button onClick={() => setActiveView('database')} className="hover:text-[#ffe17c] transition-colors">
                    Repairability Database Hub
                  </button>
                </li>
                <li>
                  <button onClick={() => setActiveView('diy')} className="hover:text-[#ffe17c] transition-colors">
                    DIY Knowledge Base &amp; Safety Gating
                  </button>
                </li>
                <li>
                  <button onClick={() => setActiveView('map')} className="hover:text-[#ffe17c] transition-colors">
                    Nearby Fixers &amp; Repair Cafes
                  </button>
                </li>
                <li>
                  <button onClick={() => setActiveView('parts')} className="hover:text-[#ffe17c] transition-colors">
                    Salvaged Spare Parts Exchange
                  </button>
                </li>
                <li>
                  <button onClick={() => setActiveView('impact')} className="hover:text-[#ffe17c] transition-colors">
                    LCA Impact &amp; Data Sources
                  </button>
                </li>
                <li>
                  <button onClick={() => setActiveView('logbook')} className="hover:text-[#ffe17c] transition-colors">
                    Digital Service Logbook
                  </button>
                </li>
              </ul>
            </div>

            <div>
              <div className="text-xs font-extrabold uppercase tracking-wider text-[#ffe17c] mb-3.5">
                Community Standards
              </div>
              <p className="text-xs text-[#b7c6c2] leading-relaxed mb-4">
                All listed technicians adhere to transparent pricing and verified component testing.
                High-voltage equipment is strictly gated to certified professionals.
              </p>
              <button
                onClick={() => setActiveView('dashboard')}
                className="h-10 px-4 bg-[#ffe17c] text-black hover:bg-white text-xs font-extrabold rounded-xl nb-btn"
              >
                Open Role Dashboard
              </button>
            </div>
          </div>

          <div className="pt-8 flex flex-col sm:flex-row items-center justify-between text-xs text-[#b7c6c2]/70 gap-4 font-medium">
            <div>
              © 2026 Revive Network Inc. All rights reserved. Zero-waste right-to-repair initiative.
            </div>
            <div className="flex items-center gap-6">
              <button onClick={() => setActiveView('diy')} className="hover:text-white">
                Safety Guidelines
              </button>
              <button onClick={() => setActiveView('impact')} className="hover:text-white">
                Impact Methodology
              </button>
              <button onClick={() => setActiveView('volunteers')} className="hover:text-white">
                Provider Verification
              </button>
            </div>
          </div>
        </div>
      </footer>
    </>
  );
};
