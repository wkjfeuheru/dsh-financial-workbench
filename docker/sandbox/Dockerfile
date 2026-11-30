FROM python:3.12-slim-bookworm
RUN useradd --uid 10001 --create-home sandbox
RUN mkdir /workspace && chown sandbox:sandbox /workspace
COPY execute.py /opt/execute.py
USER 10001:10001
WORKDIR /home/sandbox
CMD ["python", "-c", "import os; assert os.getuid() == 10001"]
