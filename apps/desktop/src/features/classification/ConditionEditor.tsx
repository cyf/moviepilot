import type {
  ClassificationCondition,
  ClassificationFieldDefinition,
  ClassificationOperator,
} from '@/shared/api/generated'
import { component, controlled, derived, desktopStrings } from '@/shared/controller'
import { MdButton, MdCheckbox, MdSelect, MdTextarea, MdTextField } from '@/shared/material'
import { fieldKey } from './facts'
import './ConditionEditor.css'

const ConditionEditor = component<
  { modelValue: ClassificationCondition; onModelValueChange?: (value: ClassificationCondition) => void } & {
    fields: ClassificationFieldDefinition[]
    depth?: number
  }
>((scope, props) => {
  const model = controlled<ClassificationCondition>(
    () => props.modelValue,
    (value) => props.onModelValueChange?.(value),
    props.modelValue,
  )

  const { t } = desktopStrings()
  const leaf = (): ClassificationCondition => ({ kind: 'compare', field: 'media.year', operator: 'gte', value: 2020 })
  function changeKind(value: string) {
    model.value =
      value === 'not'
        ? { kind: 'not', condition: leaf() }
        : value === 'all' || value === 'any'
          ? { kind: value, conditions: [leaf()] }
          : leaf()
  }
  const definition = derived(() => {
    const node = model.value
    return node.kind === 'compare' ? props.fields.find((f) => f.id === node.field) : undefined
  })
  const noValue = derived(
    () =>
      model.value.kind === 'compare' && ['exists', 'not_exists', 'is_true', 'is_false'].includes(model.value.operator),
  )
  const multiple = derived(
    () =>
      model.value.kind === 'compare' &&
      (definition.value?.value_type === 'string_list' || ['in', 'not_in', 'between'].includes(model.value.operator)),
  )
  const text = derived({
    get: () =>
      model.value.kind === 'compare'
        ? Array.isArray(model.value.value)
          ? model.value.value.join('\n')
          : String(model.value.value ?? '')
        : '',
    set: (value) => {
      if (model.value.kind !== 'compare') return
      const convert = (s: string) => (definition.value?.value_type === 'number' ? (s.trim() ? Number(s) : null) : s)
      model.value.value = multiple.value ? value.split(/\r?\n/).map(convert) : convert(value)
    },
  })
  function resetValue() {
    if (model.value.kind !== 'compare') return
    model.value.value = noValue.value
      ? null
      : multiple.value
        ? []
        : definition.value?.value_type === 'number'
          ? 0
          : definition.value?.value_type === 'boolean'
            ? false
            : ''
  }
  function changeField(value: string) {
    if (model.value.kind !== 'compare') return
    const field = props.fields.find((f) => f.id === value)
    if (!field) return
    model.value.field = field.id
    model.value.operator = field.operators[0]
    resetValue()
  }
  function changeOperator(value: string) {
    if (model.value.kind === 'compare') {
      model.value.operator = value as ClassificationOperator
      resetValue()
    }
  }
  return () => {
    const renderedModel = model.value
    const renderedFields = props.fields
    const renderedDefinition = definition.value
    const renderedNoValue = noValue.value
    const renderedMultiple = multiple.value
    const renderedText = text.value
    const renderedDepth = props.depth
    return (
      <fieldset className="classification-condition" data-screen-condition-editor="">
        <legend data-screen-condition-editor="">{t('classificationCondition')}</legend>
        <MdSelect label={t('classificationCondition')} value={renderedModel.kind} onValueChange={changeKind}>
          <option value="compare">{t('classificationCompare')}</option>
          <option value="all">{t('classificationAll')}</option>
          <option value="any">{t('classificationAny')}</option>
          <option value="not">{t('classificationNot')}</option>
        </MdSelect>
        {renderedModel.kind === 'compare' ? (
          <>
            <div className="form-grid" data-screen-condition-editor="">
              <MdSelect label={t('classificationField')} value={renderedModel.field} onValueChange={changeField}>
                {renderedFields.map((field) => (
                  <option key={field.id} value={field.id}>
                    {t(fieldKey(field.id))}
                  </option>
                ))}
              </MdSelect>
              <MdSelect
                label={t('classificationOperator')}
                value={renderedModel.operator}
                onValueChange={changeOperator}
              >
                {(renderedDefinition?.operators ?? []).map((operator) => (
                  <option key={operator} value={operator}>
                    {t(`classificationOp_${operator}`)}
                  </option>
                ))}
              </MdSelect>
            </div>
            {!renderedNoValue && renderedDefinition?.value_type === 'boolean' ? (
              <MdCheckbox
                label={t('classificationValue')}
                checked={!!renderedModel.value}
                onChange={(checked) => {
                  renderedModel.value = checked
                }}
              />
            ) : !renderedNoValue ? (
              renderedMultiple ? (
                <MdTextarea
                  id={scope.id}
                  label={t('classificationListValue')}
                  rows={3}
                  maxLength={16000}
                  value={renderedText ?? ''}
                  onValueChange={(value) => {
                    text.value = value
                  }}
                />
              ) : (
                <MdTextField
                  id={scope.id}
                  label={t('classificationValue')}
                  type={renderedDefinition?.value_type === 'number' ? 'number' : 'text'}
                  step={renderedDefinition?.value_type === 'number' ? 'any' : undefined}
                  maxLength={200}
                  value={renderedText ?? ''}
                  onValueChange={(value) => {
                    text.value = value
                  }}
                />
              )
            ) : null}
          </>
        ) : renderedModel.kind === 'not' && (renderedDepth ?? 0) < 12 ? (
          <ConditionEditor
            fields={renderedFields}
            depth={(renderedDepth ?? 0) + 1}
            modelValue={renderedModel.condition}
            onModelValueChange={(value) => {
              renderedModel.condition = value
            }}
          />
        ) : renderedModel.kind === 'all' || renderedModel.kind === 'any' ? (
          (renderedDepth ?? 0) < 12 ? (
            <>
              {renderedModel.conditions.map((_, index) => (
                <div key={index} className="classification-child" data-screen-condition-editor="">
                  <ConditionEditor
                    fields={renderedFields}
                    depth={(renderedDepth ?? 0) + 1}
                    modelValue={renderedModel.conditions[index]}
                    onModelValueChange={(value) => {
                      renderedModel.conditions[index] = value
                    }}
                  />
                  <div>
                    <MdButton
                      type="button"
                      variant="text"
                      onClick={() => {
                        renderedModel.conditions.splice(index, 1)
                      }}
                    >
                      {t('remove')}
                    </MdButton>
                  </div>
                </div>
              ))}
              <div>
                <MdButton
                  type="button"
                  variant="tonal"
                  disabled={renderedModel.conditions.length >= 64}
                  onClick={() => {
                    renderedModel.conditions.push(leaf())
                  }}
                >
                  {t('classificationAddCondition')}
                </MdButton>
              </div>
            </>
          ) : null
        ) : null}
      </fieldset>
    )
  }
})
export default ConditionEditor
