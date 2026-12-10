import * as migration_20261205_102658_initial from './20261205_102658_initial';
import * as migration_20261205_105546_rename_mcq_option_id from './20261205_105546_rename_mcq_option_id';
import * as migration_20261206_033020_add_study_content_collections from './20261206_033020_add_study_content_collections';
import * as migration_20261206_182859 from './20261206_182859';
import * as migration_20261207_214245 from './20261207_214245';
import * as migration_20261207_224219 from './20261207_224219';
import * as migration_20261208_185053 from './20261208_185053';
import * as migration_20261210_054440 from './20261210_054440';
import * as migration_20261210_072356 from './20261210_072356';

export const migrations = [
  {
    up: migration_20261205_102658_initial.up,
    down: migration_20261205_102658_initial.down,
    name: '20261205_102658_initial',
  },
  {
    up: migration_20261205_105546_rename_mcq_option_id.up,
    down: migration_20261205_105546_rename_mcq_option_id.down,
    name: '20261205_105546_rename_mcq_option_id',
  },
  {
    up: migration_20261206_033020_add_study_content_collections.up,
    down: migration_20261206_033020_add_study_content_collections.down,
    name: '20261206_033020_add_study_content_collections',
  },
  {
    up: migration_20261206_182859.up,
    down: migration_20261206_182859.down,
    name: '20261206_182859',
  },
  {
    up: migration_20261207_214245.up,
    down: migration_20261207_214245.down,
    name: '20261207_214245',
  },
  {
    up: migration_20261207_224219.up,
    down: migration_20261207_224219.down,
    name: '20261207_224219',
  },
  {
    up: migration_20261208_185053.up,
    down: migration_20261208_185053.down,
    name: '20261208_185053',
  },
  {
    up: migration_20261210_054440.up,
    down: migration_20261210_054440.down,
    name: '20261210_054440',
  },
  {
    up: migration_20261210_072356.up,
    down: migration_20261210_072356.down,
    name: '20261210_072356'
  },
];
