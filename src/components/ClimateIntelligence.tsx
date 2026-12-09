import { useMemo, useState } from 'react';
import type { ForecastPayload } from '../../shared/types.js';
import {
  assistantAnswer,
  buildInsights,
  type AssistantTopic,
} from '../lib/climateInsights.js';
import { Icon } from './icons.js';

const TOPICS: { id: AssistantTopic; label: string }[] = [
  { id: 'summary', label: 'Résumé' },
  { id: 'trend', label: 'Tendance' },
  { id: 'rain', label: 'Précipitations' },
  { id: 'anomalies', label: 'Anomalies' },
  { id: 'agronomy', label: 'Agronomie' },
];

export function ClimateIntelligence({ data }: { data: ForecastPayload }): JSX.Element {
  const insights = useMemo(() => buildInsights(data), [data]);
  const [topic, setTopic] = useState<AssistantTopic>('summary');
  const answer = useMemo(() => assistantAnswer(topic, data), [topic, data]);

  return (
    <section className="climate-intel" id="analysis" aria-labelledby="intel-heading">
      <div className="section-heading-row">
        <div>
          <p className="eyebrow">
            <Icon name="spark" size={13} /> AI Climate Intelligence
          </p>
          <h2 id="intel-heading" className="section-title">
            Lecture analytique du climat
          </h2>
        </div>
        <span className="badge badge-info">Statistiques locales · aucun LLM connecté</span>
      </div>

      <div className="intel-grid">
        <div className="intel-cards">
          {insights.map((insight) => (
            <article key={insight.id} className={`intel-card intel-${insight.tone}`}>
              <h3>{insight.title}</h3>
              <p>{insight.body}</p>
            </article>
          ))}
        </div>

        <div className="assistant" aria-label="Weather Assistant">
          <div className="assistant-head">
            <span className="assistant-avatar" aria-hidden="true">
              <Icon name="spark" size={18} />
            </span>
            <div>
              <h3>Weather Assistant</h3>
              <p>Analyse descriptive des données chargées</p>
            </div>
            <span className="assistant-status">
              <span className="live-dot" aria-hidden="true" /> local
            </span>
          </div>

          <div className="assistant-topics" role="group" aria-label="Thèmes d’analyse">
            {TOPICS.map((item) => (
              <button
                key={item.id}
                type="button"
                className={topic === item.id ? 'chip chip-active' : 'chip'}
                aria-pressed={topic === item.id}
                onClick={() => setTopic(item.id)}
              >
                {item.label}
              </button>
            ))}
          </div>

          <div className="assistant-answer" role="status" aria-live="polite">
            <span className="assistant-prompt">
              <Icon name="spark" size={14} /> {TOPICS.find((item) => item.id === topic)?.label}
            </span>
            <p>{answer}</p>
          </div>

          <p className="assistant-note">
            Réponses déterministes calculées à partir des séries de prévision. Aucun modèle de langage ni service externe
            n’est appelé ; les limites des données sont signalées telles quelles.
          </p>
        </div>
      </div>
    </section>
  );
}
