package lk.tallybridge.matching;

import lk.tallybridge.ingestion.ImportedFiles;

import org.springframework.stereotype.Service;

/** Matches everything uploaded so far. The answer is worked out fresh each time, so it is never out of date. */
@Service
public class MatchingService {

	private final ImportedFiles importedFiles;

	MatchingService(ImportedFiles importedFiles) {
		this.importedFiles = importedFiles;
	}

	public MatchingReport match() {
		return Matcher.match(importedFiles.findCompleted(), importedFiles.findProviderContracts());
	}

}
