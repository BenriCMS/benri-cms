# Opt in only on the dedicated isolated trial runtime, never the self-hosted image.
ARG BENRI_CMS_IMAGE=benri-cms:local
FROM ${BENRI_CMS_IMAGE}
ENV CMS_TRIAL_MODE=true \
    CMS_TRIAL_HOME_URL=http://benri.localhost:8180 \
    CMS_TRIAL_SIGNUP_URL=http://app.benri.localhost:8182/api/waitlist
