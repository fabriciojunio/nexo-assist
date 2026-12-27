import type { Handoff, Step } from '@nexo/agent';
import { Check, ChevronDown, TriangleAlert } from 'lucide-react';

type StepsProps = { steps: Step[]; handoff?: Handoff | undefined; align?: 'start' | 'end' };

/** O que o agent fez antes de responder. Fechado, mostra as ações; aberto, o porquê e o que achou. */
export function Steps({ steps, handoff, align = 'start' }: StepsProps) {
  if (steps.length === 0) return null;
  return (
    <details className="group min-w-0 text-xs">
      <summary
        className={`text-muted hover:text-text flex list-none flex-wrap items-center gap-x-3 gap-y-1 rounded ${align === 'end' ? 'justify-end' : ''}`}
      >
        {steps.map((step, index) => (
          <span key={index} className="inline-flex items-center gap-1">
            {step.status === 'ok' ? (
              <Check aria-hidden className="size-3" />
            ) : (
              <TriangleAlert aria-label="falhou" className="text-warning size-3" />
            )}
            {step.label}
          </span>
        ))}
        <span className="text-primary-text inline-flex items-center gap-0.5 font-medium">
          por quê
          <ChevronDown aria-hidden className="size-3 transition-transform group-open:rotate-180" />
        </span>
      </summary>
      <div className="border-line bg-canvas mt-2 rounded-lg border p-3 text-left">
        <ol className="flex flex-col gap-2.5">
          {steps.map((step, index) => (
            <li key={index}>
              <p className="text-text font-medium">
                {step.label} <span className="text-muted font-normal">· {step.ms} ms</span>
              </p>
              <p className="text-soft">Por quê: {step.reason}</p>
              <p className="text-soft">Resultado: {step.result}</p>
            </li>
          ))}
        </ol>
        {handoff && handoff.confidence !== null && (
          <p className="border-line text-soft mt-2.5 border-t pt-2.5">
            Confiança: <strong className="text-text">{handoff.confidence}%</strong>. Abaixo do mínimo para resolver
            sozinho.
          </p>
        )}
      </div>
    </details>
  );
}
