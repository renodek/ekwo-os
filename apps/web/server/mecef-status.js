import { mecefTestClient, mecefTestStatus } from './mecef.js';

try {
  const client = mecefTestClient(process.env.EASY_COMPTA_MECEF_TEST_TOKEN);
  const result = await mecefTestStatus(client, process.env.EASY_COMPTA_MECEF_TEST_NIM);
  console.log(JSON.stringify(result, null, 2));
} catch (error) {
  console.error(error.name === 'MecefError' ? error.message : 'La vérification e-MECeF a échoué.');
  process.exitCode = 1;
}
