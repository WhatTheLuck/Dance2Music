import { useMemo } from 'react'
import type { RhythmPercussionSettings } from '../config/rhythmPercussion'
import { buildRhythmProbabilityCache } from '../engines/RhythmPercussionEngine'

function percentage(weight: number) {
  if (weight === 0) return '0%'
  if (weight < 0.001) return '<0.1%'
  return `${(weight * 100).toFixed(1)}%`
}

export function RhythmProbabilityHistograms({ settings, currentStep }: { settings: RhythmPercussionSettings; currentStep: number }) {
  const distributions = useMemo(() => buildRhythmProbabilityCache(settings), [settings])
  return (
    <div className="rhythm-probabilities">
      <p className="probability-explanation">每步显示首次抽样的音色概率。禁止音色为 0%；同一步触发多个音色时，选中后从剩余音色中重新抽样。</p>
      <div className="probability-legend" aria-label="音色与音高对应">
        {settings.instruments.map(instrument => <span key={instrument.id}><b>{instrument.pitch}</b>{instrument.name}</span>)}
      </div>
      <div className="probability-step-list" aria-label="32 步概率分布">
        {distributions.map((distribution, step) => {
          const weights = new Map(distribution.map(entry => [entry.instrument.id, entry.weight]))
          return (
            <section className={`step-probability-chart${currentStep === step ? ' is-current' : ''}`} key={step} aria-label={`第 ${step + 1} 步概率分布`} aria-current={currentStep === step ? 'step' : undefined}>
              <div className="probability-step-label"><strong>Step {String(step + 1).padStart(2, '0')}</strong><span>{currentStep === step ? '正在播放' : distribution.length ? '首次抽样' : '全部禁止'}</span><small><span>100%</span><span>50%</span><span>0%</span></small></div>
              <div className="probability-bars" role="img" aria-label={settings.instruments.map(instrument => `${instrument.name} ${percentage(weights.get(instrument.id) ?? 0)}`).join('，')}>
                {settings.instruments.map(instrument => {
                  const weight = weights.get(instrument.id) ?? 0
                  return (
                    <div className="probability-column" key={instrument.id} data-instrument-id={instrument.id} data-probability={weight} title={`${instrument.pitch} · ${instrument.name}：${(weight * 100).toFixed(4)}%`}>
                      <div className="probability-bar-well"><span className="probability-value">{percentage(weight)}</span><i className={weight === 0 ? 'is-zero' : ''} style={{ height: `${weight * 100}%` }} /></div>
                      <b>{instrument.pitch}</b><span className="probability-instrument-name">{instrument.name}</span>
                    </div>
                  )
                })}
              </div>
            </section>
          )
        })}
      </div>
    </div>
  )
}
