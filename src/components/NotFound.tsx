import React from 'react';
import { ArrowLeft, Compass, Wrench } from 'lucide-react';
import { navigateTo } from '../utils/router';

interface NotFoundProps {
  path?: string;
}

export const NotFound: React.FC<NotFoundProps> = ({ path }) => {
  return (
    <section className="min-h-[75vh] bg-[#f4f4f5] py-16 px-4 flex items-center justify-center">
      <div className="max-w-lg w-full bg-white border-2 border-black rounded-3xl p-8 sm:p-10 nb-shadow-xl text-center space-y-5">
        <div className="inline-flex items-center justify-center w-16 h-16 bg-[#ffe17c] border-2 border-black rounded-2xl mx-auto">
          <Wrench className="w-8 h-8 text-black" />
        </div>

        <div className="space-y-2">
          <span className="inline-block px-3 py-1 bg-[#171e19] text-[#ffe17c] font-mono text-xs font-extrabold rounded-md uppercase tracking-widest">
            Error 404
          </span>
          <h1 className="font-display font-extrabold text-3xl sm:text-4xl tracking-tight text-black">
            Page Not Found
          </h1>
          <p className="text-sm text-neutral-700 font-medium">
            {path
              ? `We couldn't find "${path}" in the Revive Network directory.`
              : "The page you're looking for doesn't exist or has been moved."}
          </p>
        </div>

        <div className="flex flex-col sm:flex-row gap-3 justify-center pt-2">
          <button
            type="button"
            onClick={() => navigateTo('/')}
            className="nb-btn h-11 px-5 bg-[#ffe17c] text-black text-xs font-extrabold rounded-xl inline-flex items-center justify-center gap-2"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Home</span>
          </button>
          <button
            type="button"
            onClick={() => navigateTo('/hub')}
            className="nb-btn h-11 px-5 bg-[#171e19] text-[#ffe17c] text-xs font-extrabold rounded-xl inline-flex items-center justify-center gap-2"
          >
            <Compass className="w-4 h-4" />
            <span>Open Repair Hub</span>
          </button>
        </div>
      </div>
    </section>
  );
};
