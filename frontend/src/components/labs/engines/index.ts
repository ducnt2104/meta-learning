import React from 'react';
import type { LabEngineProps, LabEngineType } from '@/labs-catalog/types';

export const LAB_ENGINE_REGISTRY: Record<
  LabEngineType,
  React.LazyExoticComponent<React.ComponentType<LabEngineProps>>
> = {
  // Toán (5)
  math_function_2d3d: React.lazy(() => import('./MathFunction2D3DEngine')),
  math_solid_geometry_3d: React.lazy(() => import('./MathSolidGeometry3DEngine')),
  math_calculus: React.lazy(() => import('./MathCalculusEngine')),
  math_monte_carlo: React.lazy(() => import('./MathMonteCarloEngine')),
  math_vector_matrix: React.lazy(() => import('./MathVectorMatrixEngine')),
  // Vật lí (5)
  physics_mechanics: React.lazy(() => import('./PhysicsMechanicsEngine')),
  physics_circuit: React.lazy(() => import('./PhysicsCircuitEngine')),
  physics_optics_waves: React.lazy(() => import('./PhysicsOpticsWavesEngine')),
  physics_em_field_3d: React.lazy(() => import('./PhysicsEMField3DEngine')),
  physics_thermo_nuclear: React.lazy(() => import('./PhysicsThermoNuclearEngine')),
  // Hóa học (3)
  chem_vsepr_3d: React.lazy(() => import('./ChemVsepr3DEngine')),
  chem_titration_kinetics: React.lazy(() => import('./ChemTitrationKineticsEngine')),
  chem_electrochem: React.lazy(() => import('./ChemElectrochemEngine')),
  // Sinh học (2)
  bio_cell_anatomy_3d: React.lazy(() => import('./BioCellAnatomy3DEngine')),
  bio_genetics_ecology: React.lazy(() => import('./BioGeneticsEcologyEngine')),
  // Tin học (2)
  cs_algorithm_visualizer: React.lazy(() => import('./CsAlgorithmVisualizerEngine')),
  cs_logic_cpu: React.lazy(() => import('./CsLogicCpuEngine')),
  // Lịch sử – Địa lí (2)
  history_timeline_campaign: React.lazy(() => import('./HistoryTimelineCampaignEngine')),
  geo_earth_climate_3d: React.lazy(() => import('./GeoEarthClimate3DEngine')),
  // Ngữ văn – Tiếng Anh (2)
  lit_mindmap_studio: React.lazy(() => import('./LitMindmapStudioEngine')),
  lang_ipa_sentence_lab: React.lazy(() => import('./LangIpaSentenceLabEngine')),
};
