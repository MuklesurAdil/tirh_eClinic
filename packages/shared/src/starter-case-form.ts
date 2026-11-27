import type { CaseFormDefinition } from './case-forms';

export const STARTER_CASE_FORM_NAME = 'Classical homoeopathy case taking';

const thermal = [
  { value: 'chilly', label: 'Chilly' },
  { value: 'hot', label: 'Hot' },
  { value: 'ambithermal', label: 'Ambithermal' },
];

const thirst = [
  { value: 'thirstless', label: 'Thirstless' },
  { value: 'small_sips', label: 'Thirsty, small sips' },
  { value: 'large_quantity', label: 'Thirsty, large quantities' },
  { value: 'frequent', label: 'Thirsty, frequent' },
];

/**
 * A starting point for a clinic. The doctor can copy it and change sections or
 * fields; every change is saved as a new version of that clinic's template.
 */
export const STARTER_CASE_FORM: CaseFormDefinition = {
  sections: [
    {
      id: 'presenting',
      title: 'Presenting complaints',
      description: 'Record the complaint in the patient\'s own words, then the complete symptom.',
      fields: [
        { id: 'chief_complaint', type: 'textarea', label: 'Chief complaint', required: true },
        { id: 'onset', type: 'text', label: 'Onset and cause' },
        { id: 'duration', type: 'text', label: 'Duration' },
        { id: 'location', type: 'text', label: 'Location and extension' },
        { id: 'sensation', type: 'textarea', label: 'Sensation' },
        { id: 'better_with', type: 'textarea', label: 'Modalities: better with' },
        { id: 'worse_with', type: 'textarea', label: 'Modalities: worse from' },
        { id: 'concomitants', type: 'textarea', label: 'Concomitant symptoms' },
      ],
    },
    {
      id: 'mental',
      title: 'Mental generals',
      fields: [
        { id: 'temperament', type: 'textarea', label: 'Temperament and disposition' },
        {
          id: 'fears',
          type: 'multiselect',
          label: 'Fears',
          options: [
            { value: 'dark', label: 'Dark' },
            { value: 'heights', label: 'Heights' },
            { value: 'thunderstorm', label: 'Thunderstorm' },
            { value: 'death', label: 'Death' },
            { value: 'disease', label: 'Disease' },
            { value: 'animals', label: 'Animals' },
            { value: 'crowd', label: 'Crowd' },
            { value: 'alone', label: 'Being alone' },
            { value: 'other', label: 'Other' },
          ],
        },
        { id: 'emotional_causes', type: 'textarea', label: 'Ailments from grief, anger, fright, or disappointment' },
        { id: 'sleep_dreams', type: 'textarea', label: 'Sleep and dreams' },
      ],
    },
    {
      id: 'physical',
      title: 'Physical generals',
      fields: [
        { id: 'thermal', type: 'select', label: 'Thermal state', options: thermal },
        { id: 'thirst', type: 'select', label: 'Thirst', options: thirst },
        { id: 'appetite', type: 'textarea', label: 'Appetite' },
        { id: 'desires', type: 'textarea', label: 'Desires' },
        { id: 'aversions', type: 'textarea', label: 'Aversions' },
        { id: 'perspiration', type: 'textarea', label: 'Perspiration' },
        { id: 'stool_urine', type: 'textarea', label: 'Stool and urine' },
        { id: 'menstrual_history', type: 'textarea', label: 'Menstrual and obstetric history' },
      ],
    },
    {
      id: 'history',
      title: 'History',
      fields: [
        { id: 'past_history', type: 'textarea', label: 'Past illnesses, surgeries, and injuries' },
        { id: 'family_history', type: 'textarea', label: 'Family history' },
        { id: 'treatment_history', type: 'textarea', label: 'Previous treatment and medicines taken' },
        { id: 'vaccination_history', type: 'text', label: 'Vaccination history' },
      ],
    },
    {
      id: 'assessment',
      title: 'Assessment',
      fields: [
        { id: 'general_appearance', type: 'textarea', label: 'General appearance and physiognomy' },
        {
          id: 'miasm',
          type: 'select',
          label: 'Predominant miasm',
          options: [
            { value: 'psora', label: 'Psora' },
            { value: 'sycosis', label: 'Sycosis' },
            { value: 'syphilis', label: 'Syphilis' },
            { value: 'tubercular', label: 'Tubercular' },
            { value: 'mixed', label: 'Mixed' },
          ],
        },
        { id: 'totality', type: 'textarea', label: 'Totality of symptoms' },
        { id: 'follow_up_plan', type: 'textarea', label: 'Plan and follow-up' },
      ],
    },
  ],
};
